import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensurePaymentLink } from "@/lib/billing";
import { log } from "@/lib/log";
import { computeMetrics, type MetricAssessment, type MetricHomework, type MetricSession } from "@/lib/metrics";
import { processWhatsAppQueue, queueNotification } from "@/lib/notifications/queue";
import { notifyStrings } from "@/lib/notifications/templates";
import { computePayout, payoutPeriodKey, payoutTeacherId } from "@/lib/payouts";
import { listPayments, razorpayConfigured } from "@/lib/razorpay";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { addDays, istDate, istToUtc } from "@/lib/time";

/**
 * Scheduled jobs (PROJECT_SPEC Section 11). Every job is idempotent: database unique keys
 * (sessions, alerts.dedupe_key, notification_log.dedupe_key, payouts) make re-runs harmless.
 * Times are IST; storage is UTC.
 */

type Db = SupabaseClient;
const db = (): Db => createSupabaseAdminClient();

async function settings(client: Db): Promise<Map<string, unknown>> {
  const { data } = await client.from("app_settings").select("key, value");
  return new Map((data ?? []).map((r) => [r.key as string, r.value as unknown]));
}
const num = (m: Map<string, unknown>, key: string, fallback: number) => {
  const v = Number(m.get(key));
  return Number.isFinite(v) ? v : fallback;
};

export async function generateSessionsJob(): Promise<number> {
  const { data, error } = await db().rpc("generate_sessions", { p_days: 14 });
  if (error) throw new Error(`generate_sessions: ${error.message}`);
  return Number(data ?? 0);
}

export async function autoConfirmJob(): Promise<number> {
  const { data, error } = await db().rpc("auto_confirm_sessions");
  if (error) throw new Error(`auto_confirm: ${error.message}`);
  return Number(data ?? 0);
}

/** Unmarked sessions past no_show_alert_min: open an alert and tell the parent (replacement offer). */
export async function noShowCheckJob(): Promise<number> {
  const client = db();
  const s = await settings(client);
  const minutes = num(s, "no_show_alert_min", 30);
  const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data } = await client
    .from("sessions")
    .select("id, assignment_id, substitute_teacher_id, assignments(teacher_id)")
    .eq("status", "scheduled")
    .is("arrival_at", null)
    .lt("scheduled_start", cutoff)
    .gt("scheduled_start", since)
    .limit(200);
  let opened = 0;
  for (const row of (data ?? []) as unknown as { id: string; assignment_id: string; substitute_teacher_id: string | null; assignments: { teacher_id: string } }[]) {
    const { error } = await client.from("alerts").insert({
      type: "no_show",
      assignment_id: row.assignment_id,
      teacher_id: row.substitute_teacher_id ?? row.assignments.teacher_id,
      session_id: row.id,
      severity: "high",
      due_by: new Date(Date.now() + 2 * 3600_000).toISOString(),
      dedupe_key: `no_show:${row.id}`,
    });
    if (!error) {
      opened += 1;
      await queueNotification({ template: "teacher_late_alert", relatedId: row.id, dedupeKey: `late:${row.id}` });
    }
  }
  return opened;
}

function weekKey(date: string): string {
  return payoutPeriodKey(date, true);
}

/** Sunday evening summary per active assignment (last 7 days). */
export async function weeklySummaryJob(): Promise<number> {
  const client = db();
  const today = istDate();
  const from = istToUtc(addDays(today, -6), "00:00").toISOString();
  const { data: assignments } = await client.from("assignments").select("id, students(parents(profiles(language)))").eq("status", "active");
  let queued = 0;
  for (const a of (assignments ?? []) as unknown as { id: string; students: { parents: { profiles: { language: string } } } }[]) {
    const lang = a.students?.parents?.profiles?.language === "en" ? "en" : "hi";
    const strings = notifyStrings(lang);
    const [{ data: sessions }, { data: homework }] = await Promise.all([
      client.from("sessions").select("status, is_late, scheduled_start, topic_text").eq("assignment_id", a.id).gte("scheduled_start", from),
      client.from("homework").select("completion, sessions!inner(assignment_id, scheduled_start)").eq("sessions.assignment_id", a.id).gte("sessions.scheduled_start", from),
    ]);
    const m = computeMetrics({ sessions: (sessions ?? []) as MetricSession[], homework: (homework ?? []) as unknown as MetricHomework[], assessments: [] });
    if (m.classes_planned === 0) continue;
    await queueNotification({
      template: "weekly_summary",
      relatedId: a.id,
      dedupeKey: `weekly:${a.id}:${weekKey(today)}`,
      vars: {
        held: m.classes_held,
        planned: m.classes_planned,
        on_time_text: m.late_count === 0 ? strings.onTime : strings.lateTimes.replace("{count}", String(m.late_count)),
        topics: m.topics.slice(0, 4).join(", ") || strings.none,
        hw_done: m.homework_done,
        hw_total: m.homework_total,
        positive: m.attendance_pct === 100 ? "100% hazri 🌟" : strings.keepGoing,
        focus: m.homework_pct !== null && m.homework_pct < 70 ? "Homework" : strings.none,
        next_plan: strings.nextPlanDefault,
      },
    });
    queued += 1;
  }
  return queued;
}

/** Renewal cycles + reminders before cycle end; overdue marking. */
export async function feeRemindersJob(): Promise<{ renewals: number; overdue: number }> {
  const client = db();
  const s = await settings(client);
  const daysBefore = num(s, "fee_reminder_days_before", 3);
  const today = istDate();
  const horizon = addDays(today, daysBefore);

  // 1) Paid cycles ending soon for active assignments: create the next cycle and remind.
  const { data: ending } = await client
    .from("billing_cycles")
    .select("id, assignment_id, cycle_no, period_end, assignments!inner(status)")
    .eq("status", "paid")
    .eq("assignments.status", "active")
    .lte("period_end", horizon)
    .gte("period_end", addDays(today, -1));
  let renewals = 0;
  for (const c of (ending ?? []) as { id: string; assignment_id: string; cycle_no: number }[]) {
    const { data: latest } = await client.from("billing_cycles").select("cycle_no").eq("assignment_id", c.assignment_id).order("cycle_no", { ascending: false }).limit(1).single();
    if (latest && latest.cycle_no !== c.cycle_no) continue; // next cycle already exists
    const { data: nextId, error } = await client.rpc("create_next_cycle", { p_assignment_id: c.assignment_id });
    if (error || !nextId) continue;
    await ensurePaymentLink(String(nextId));
    await queueNotification({ template: "renewal_reminder", relatedId: String(nextId), dedupeKey: `renew:${nextId}` });
    renewals += 1;
  }

  // 2) Unpaid cycles past their due date: mark overdue, alert, remind every 3 days.
  const { data: late } = await client.from("billing_cycles").select("id, assignment_id, due_date").eq("status", "due").lt("due_date", today);
  for (const c of (late ?? []) as { id: string; assignment_id: string }[]) {
    await client.from("billing_cycles").update({ status: "overdue" }).eq("id", c.id).eq("status", "due");
    await client.from("alerts").insert({ type: "fee_overdue", assignment_id: c.assignment_id, severity: "medium", dedupe_key: `fee_overdue:${c.id}` });
  }
  const { data: overdue } = await client.from("billing_cycles").select("id").eq("status", "overdue");
  const bucket = Math.floor(Date.parse(`${today}T00:00:00Z`) / (3 * 86400000));
  for (const c of overdue ?? []) await queueNotification({ template: "fee_reminder", relatedId: c.id as string, dedupeKey: `fee:${c.id}:od${bucket}` });
  return { renewals, overdue: late?.length ?? 0 };
}

/** Builds (or rebuilds) report cards for a month; queues them to parents if auto-send is on. */
export async function monthlyReportsJob(periodStart?: string, options: { send?: boolean } = {}): Promise<number> {
  const client = db();
  const s = await settings(client);
  const start = periodStart ?? `${addDays(`${istDate().slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
  const nextMonth = new Date(`${start}T12:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const end = addDays(nextMonth.toISOString().slice(0, 10), -1);
  const fromIso = istToUtc(start, "00:00").toISOString();
  const toIso = istToUtc(addDays(end, 1), "00:00").toISOString();

  const { data: assignments } = await client.from("assignments").select("id, status").in("status", ["active", "paused", "ended"]);
  let count = 0;
  for (const a of assignments ?? []) {
    const [{ data: sessions }, { data: homework }, { data: assessments }] = await Promise.all([
      client.from("sessions").select("status, is_late, scheduled_start, topic_text").eq("assignment_id", a.id).gte("scheduled_start", fromIso).lt("scheduled_start", toIso),
      client.from("homework").select("completion, sessions!inner(assignment_id, scheduled_start)").eq("sessions.assignment_id", a.id).gte("sessions.scheduled_start", fromIso).lt("sessions.scheduled_start", toIso),
      client.from("assessments").select("type, subject, score, max_score, taken_on, source").eq("assignment_id", a.id).lte("taken_on", end),
    ]);
    const m = computeMetrics({
      sessions: (sessions ?? []) as MetricSession[],
      homework: (homework ?? []) as unknown as MetricHomework[],
      assessments: (assessments ?? []) as MetricAssessment[],
      now: new Date(toIso),
    });
    if (m.classes_planned === 0) continue;
    const { data: existing } = await client.from("monthly_reports").select("id, sent_at").eq("assignment_id", a.id).eq("period_start", start).maybeSingle();
    const { data: saved, error } = await client
      .from("monthly_reports")
      .upsert({ id: existing?.id, assignment_id: a.id, period_start: start, period_end: end, metrics: m }, { onConflict: "assignment_id,period_start" })
      .select("id")
      .single();
    if (error || !saved) continue;
    count += 1;
    const autoSend = options.send ?? s.get("monthly_report_auto_send") !== false;
    if (autoSend && !existing?.sent_at) {
      await client.from("monthly_reports").update({ sent_at: new Date().toISOString() }).eq("id", saved.id);
      await queueNotification({ template: "monthly_report", relatedId: saved.id as string, dedupeKey: `report:${saved.id}` });
    }
  }
  return count;
}

/** Recomputes pending payouts from payout-eligible sessions not yet paid. */
export async function payoutCalcJob(): Promise<number> {
  const client = db();
  const s = await settings(client);
  const weeklyWeeks = num(s, "new_teacher_weekly_payout_weeks", 4);
  const { data } = await client
    .from("sessions")
    .select(
      "id, assignment_id, scheduled_start, substitute_teacher_id, substitute:teachers!sessions_substitute_teacher_id_fkey(new_teacher_weekly_payout, approved_at), " +
        "billing_cycles(amount_paise, sessions_planned), assignments!inner(teacher_id, commission_pct, fee_paise_per_cycle, sessions_per_cycle, teachers(new_teacher_weekly_payout, approved_at))",
    )
    .eq("payout_eligible", true)
    .is("payout_id", null)
    .limit(5000);
  type Row = {
    id: string; assignment_id: string; scheduled_start: string;
    substitute_teacher_id: string | null;
    substitute: { new_teacher_weekly_payout: boolean; approved_at: string | null } | null;
    billing_cycles: { amount_paise: number; sessions_planned: number } | null;
    assignments: { teacher_id: string; commission_pct: number; fee_paise_per_cycle: number; sessions_per_cycle: number; teachers: { new_teacher_weekly_payout: boolean; approved_at: string | null } };
  };
  const rows = (data ?? []) as unknown as Row[];
  const { data: paidRows } = await client.from("payouts").select("teacher_id, cycle_ref").eq("status", "paid");
  const paid = new Set((paidRows ?? []).map((p) => `${p.teacher_id}|${p.cycle_ref}`));

  const groups = new Map<string, { teacherId: string; ref: string; weekly: boolean; rows: Row[] }>();
  for (const r of rows) {
    const day = istDate(new Date(r.scheduled_start));
    // A backup teacher who took the class is paid for it, not the assigned teacher.
    const teacherId = payoutTeacherId({ substituteTeacherId: r.substitute_teacher_id, assignedTeacherId: r.assignments.teacher_id });
    const t = r.substitute_teacher_id ? r.substitute : r.assignments.teachers;
    const weekly = Boolean(t?.new_teacher_weekly_payout && t.approved_at && Date.parse(r.scheduled_start) < Date.parse(t.approved_at) + weeklyWeeks * 7 * 86400000);
    let ref = payoutPeriodKey(day, weekly);
    // A late-confirmed session whose period was already paid goes into the current month.
    if (paid.has(`${teacherId}|${ref}`)) ref = payoutPeriodKey(istDate(), false);
    const key = `${teacherId}|${ref}`;
    const g = groups.get(key) ?? { teacherId, ref, weekly, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }

  let upserts = 0;
  for (const g of groups.values()) {
    const totals = computePayout(
      g.rows.map((r) => ({
        sessionId: r.id,
        assignmentId: r.assignment_id,
        cycleAmountPaise: r.billing_cycles?.amount_paise ?? r.assignments.fee_paise_per_cycle,
        sessionsPlanned: r.billing_cycles?.sessions_planned ?? r.assignments.sessions_per_cycle,
        commissionPct: Number(r.assignments.commission_pct),
      })),
    );
    const { error } = await client.from("payouts").upsert(
      {
        teacher_id: g.teacherId,
        cycle_ref: g.ref,
        period_kind: g.weekly ? "weekly" : "monthly",
        sessions_count: totals.sessions,
        gross_paise: totals.gross,
        commission_paise: totals.commission,
        net_paise: totals.net,
        session_ids: g.rows.map((r) => r.id),
        details: { by_assignment: totals.byAssignment },
        status: "pending",
      },
      { onConflict: "teacher_id,cycle_ref" },
    );
    if (error) log.error("payout_upsert_failed", { code: error.code ?? null });
    else upserts += 1;
  }
  return upserts;
}

/** Homework-low, marks-drop and feedback-timer alerts, plus housekeeping. */
export async function alertRulesJob(): Promise<number> {
  const client = db();
  const s = await settings(client);
  const hwLow = num(s, "homework_low_pct", 50);
  const marksDrop = num(s, "marks_drop_alert_pct", 15);
  const today = istDate();
  let opened = 0;
  const open = async (row: Record<string, unknown>) => {
    const { error } = await client.from("alerts").insert(row);
    if (!error) opened += 1;
  };

  const { data: assignments } = await client.from("assignments").select("id, teacher_id").eq("status", "active");
  for (const a of assignments ?? []) {
    // Homework below threshold in each of the last two weeks.
    const weeks = [0, 1].map((w) => ({ from: istToUtc(addDays(today, -7 * (w + 1)), "00:00").toISOString(), to: istToUtc(addDays(today, -7 * w), "00:00").toISOString() }));
    const pcts: (number | null)[] = [];
    for (const w of weeks) {
      const { data: hw } = await client.from("homework").select("completion, sessions!inner(assignment_id, scheduled_start)").eq("sessions.assignment_id", a.id).gte("sessions.scheduled_start", w.from).lt("sessions.scheduled_start", w.to);
      pcts.push(computeMetrics({ sessions: [], homework: (hw ?? []) as unknown as MetricHomework[], assessments: [] }).homework_pct);
    }
    if (pcts.every((p) => p !== null && p < hwLow)) {
      await open({ type: "homework_low", assignment_id: a.id, teacher_id: a.teacher_id, severity: "medium", dedupe_key: `homework_low:${a.id}:${weekKey(today)}` });
    }
    // Latest monthly test vs the previous one.
    const { data: tests } = await client.from("assessments").select("score, max_score, taken_on").eq("assignment_id", a.id).eq("type", "monthly").order("taken_on", { ascending: false }).limit(2);
    if (tests && tests.length === 2) {
      const [now, prev] = tests.map((x) => (Number(x.score) / Number(x.max_score)) * 100);
      if (prev! - now! >= marksDrop) {
        await open({ type: "marks_drop", assignment_id: a.id, teacher_id: a.teacher_id, severity: "medium", dedupe_key: `marks_drop:${a.id}:${tests[0]!.taken_on}` });
      }
    }
  }

  // Feedback not answered within its 48-hour window.
  const { data: overdue } = await client.from("feedback").select("id, assignment_id").is("responded_at", null).lt("response_due_at", new Date().toISOString());
  for (const f of overdue ?? []) {
    await open({ type: "feedback_response", assignment_id: f.assignment_id, severity: "high", dedupe_key: `feedback_overdue:${f.id}` });
  }
  // Pending data deletion requests.
  const { data: deletions } = await client.from("data_deletion_requests").select("id").eq("status", "pending");
  for (const d of deletions ?? []) await open({ type: "data_deletion", severity: "medium", dedupe_key: `deletion:${d.id}` });

  await client.rpc("otp_attempts_cleanup", { p_older_than: "7 days" });
  return opened;
}

/** Compares the last 2 days of Razorpay captured payments with local records. */
export async function reconcilePaymentsJob(): Promise<number> {
  if (!razorpayConfigured()) return 0;
  const client = db();
  const to = new Date();
  const from = new Date(to.getTime() - 2 * 86400000);
  const remote = await listPayments(from, to);
  let mismatches = 0;
  for (const p of remote.items.filter((x) => x.status === "captured")) {
    const { data } = await client.from("payments").select("id").eq("razorpay_payment_id", p.id).maybeSingle();
    if (!data) {
      mismatches += 1;
      await client.from("alerts").insert({ type: "reconcile_mismatch", severity: "high", dedupe_key: `reconcile:${p.id}`, notes: `${p.id} ${p.amount}` });
    }
  }
  return mismatches;
}

/** Deletes live videos 30 days after the teacher was approved (the document row stays). */
export async function purgeLivenessVideosJob(): Promise<number> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("teacher_documents")
    .select("id, storage_path")
    .eq("type", "liveness_video")
    .is("deleted_at", null)
    .lte("delete_after", new Date().toISOString())
    .limit(100);
  let done = 0;
  for (const row of data ?? []) {
    const { error } = await db.storage.from("teacher-docs").remove([row.storage_path as string]);
    if (error) continue;
    await db.from("teacher_documents").update({ deleted_at: new Date().toISOString() }).eq("id", row.id);
    done += 1;
  }
  return done;
}

export const JOBS = {
  generate_sessions: generateSessionsJob,
  no_show_check: noShowCheckJob,
  auto_confirm: autoConfirmJob,
  weekly_summary: weeklySummaryJob,
  fee_reminders: feeRemindersJob,
  monthly_reports: () => monthlyReportsJob(),
  payout_calc: payoutCalcJob,
  alert_rules: alertRulesJob,
  reconcile_payments: reconcilePaymentsJob,
  whatsapp_retry: () => processWhatsAppQueue(),
  purge_liveness_videos: purgeLivenessVideosJob,
} as const;
export type JobName = keyof typeof JOBS;

/** Morning batch (Vercel Hobby allows daily crons): everything daily, plus monthly on the 1st (IST). */
export async function runDaily(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const order: JobName[] = ["generate_sessions", "auto_confirm", "fee_reminders", "payout_calc", "alert_rules", "reconcile_payments", "whatsapp_retry", "purge_liveness_videos"];
  if (istDate().endsWith("-01")) order.push("monthly_reports");
  for (const name of order) {
    try {
      out[name] = await JOBS[name]();
    } catch (error) {
      out[name] = "error";
      log.error("job_failed", { job: name, message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    }
  }
  return out;
}

/** Evening batch: no-show check, and the weekly summary on Sundays (IST). */
export async function runEvening(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const order: JobName[] = ["no_show_check", "auto_confirm", "whatsapp_retry"];
  if (new Date(Date.now() + 5.5 * 3600_000).getUTCDay() === 0) order.push("weekly_summary");
  for (const name of order) {
    try {
      out[name] = await JOBS[name]();
    } catch (error) {
      out[name] = "error";
      log.error("job_failed", { job: name, message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    }
  }
  return out;
}
