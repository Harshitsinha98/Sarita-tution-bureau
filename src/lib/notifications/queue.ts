import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupportWhatsApp } from "@/lib/config";
import { formatDate, formatDateTime, formatTime, subjectsLabel } from "@/lib/format";
import { confirmLinks, appUrl } from "@/lib/links";
import { log } from "@/lib/log";
import { formatPaise } from "@/lib/money";
import { getPublicCatalog, label } from "@/lib/settings";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { notifyStrings, renderTemplate, type TemplateName } from "./templates";
import { sendWhatsAppTemplate, whatsappApiConfigured } from "./whatsapp";

/**
 * NotificationService entry point. Resolves the recipient and template variables from the
 * related record, writes a notification_log row, and sends it:
 *   - WhatsApp Cloud API when configured and the recipient opted in, else
 *   - manual_whatsapp: the admin "Messages" screen shows a ready wa.me link.
 * Never throws: a failed notification must not break the action that triggered it.
 */

export type NotifyInput = {
  template: TemplateName;
  /** Id of the record the template is about (offer, demo, session, billing cycle, report, payout, assignment). */
  relatedId: string;
  dedupeKey: string;
  /** Extra variables (e.g. pre-computed weekly summary). */
  vars?: Record<string, string | number>;
};

type Recipient = { profileId: string; phone: string | null; language: "hi" | "en"; optIn: boolean; name: string | null };
type Resolved = { recipient: Recipient; vars: Record<string, string | number>; relatedType: string };

type ProfileRow = { id: string; phone: string | null; language: string; whatsapp_opt_in: boolean; full_name: string | null };

function toRecipient(p: ProfileRow | null | undefined): Recipient | null {
  if (!p) return null;
  return { profileId: p.id, phone: p.phone, language: p.language === "en" ? "en" : "hi", optIn: p.whatsapp_opt_in, name: p.full_name };
}

const PROFILE = "id, phone, language, whatsapp_opt_in, full_name";

async function resolve(db: SupabaseClient, input: NotifyInput): Promise<Resolved | null> {
  const app = appUrl();
  const catalog = await getPublicCatalog();
  switch (input.template) {
    case "teacher_offer": {
      const { data } = await db
        .from("offers")
        .select(`id, teachers(profiles(${PROFILE})), requests(subjects, locality, mode, students(first_name, class))`)
        .eq("id", input.relatedId)
        .maybeSingle();
      const o = data as unknown as { teachers: { profiles: ProfileRow }; requests: { subjects: string[]; locality: string | null; mode: string; students: { first_name: string; class: string } | null } } | null;
      const r = toRecipient(o?.teachers?.profiles);
      if (!o || !r) return null;
      const cls = catalog.classes.find((c) => c.code === o.requests.students?.class);
      return {
        recipient: r,
        relatedType: "offer",
        vars: {
          teacher: r.name ?? "",
          child: o.requests.students?.first_name ?? "",
          class: cls ? label(cls, r.language) : (o.requests.students?.class ?? ""),
          subjects: subjectsLabel(catalog, o.requests.subjects, r.language),
          locality: o.requests.mode === "online" ? notifyStrings(r.language).online : (o.requests.locality ?? ""),
          link: `${app}/teacher`,
        },
      };
    }
    case "demo_scheduled": {
      const { data } = await db
        .from("demos")
        .select(`scheduled_at, teachers(profiles(full_name)), requests(students(first_name), parents(profiles(${PROFILE})))`)
        .eq("id", input.relatedId)
        .maybeSingle();
      const d = data as unknown as { scheduled_at: string; teachers: { profiles: { full_name: string | null } }; requests: { students: { first_name: string } | null; parents: { profiles: ProfileRow } } } | null;
      const r = toRecipient(d?.requests?.parents?.profiles);
      if (!d || !r) return null;
      return {
        recipient: r,
        relatedType: "demo",
        vars: { child: d.requests.students?.first_name ?? "", when: formatDateTime(d.scheduled_at, r.language), teacher: d.teachers.profiles.full_name ?? "", link: `${app}/parent` },
      };
    }
    case "session_confirm_request":
    case "teacher_late_alert": {
      const { data } = await db
        .from("sessions")
        .select(`id, scheduled_start, assignments(students(first_name, parents(profiles(${PROFILE}))))`)
        .eq("id", input.relatedId)
        .maybeSingle();
      const s = data as unknown as { id: string; scheduled_start: string; assignments: { students: { first_name: string; parents: { profiles: ProfileRow } } } } | null;
      const r = toRecipient(s?.assignments?.students?.parents?.profiles);
      if (!s || !r) return null;
      const base = { child: s.assignments.students.first_name, time: formatTime(s.scheduled_start, r.language) };
      if (input.template === "teacher_late_alert") {
        return { recipient: r, relatedType: "session", vars: { ...base, support: `+${getSupportWhatsApp()}` } };
      }
      const links = confirmLinks(s.id);
      return { recipient: r, relatedType: "session", vars: { ...base, yes: links.yes, no: links.no } };
    }
    case "fee_reminder":
    case "renewal_reminder":
    case "payment_receipt": {
      const { data } = await db
        .from("billing_cycles")
        .select(`id, period_start, period_end, due_date, amount_paise, credit_applied_paise, tax_paise, razorpay_link_url, assignments(students(first_name, parents(profiles(${PROFILE}))))`)
        .eq("id", input.relatedId)
        .maybeSingle();
      const c = data as unknown as {
        id: string; period_start: string; period_end: string; due_date: string | null; amount_paise: number; credit_applied_paise: number; tax_paise: number; razorpay_link_url: string | null;
        assignments: { students: { first_name: string; parents: { profiles: ProfileRow } } };
      } | null;
      const r = toRecipient(c?.assignments?.students?.parents?.profiles);
      if (!c || !r) return null;
      const payable = Math.max(0, c.amount_paise - c.credit_applied_paise + c.tax_paise);
      return {
        recipient: r,
        relatedType: "billing_cycle",
        vars: {
          child: c.assignments.students.first_name,
          amount: formatPaise(payable, r.language),
          due: formatDate(c.due_date ?? c.period_start, r.language),
          date: formatDate(c.period_end, r.language),
          period: `${formatDate(c.period_start, r.language)} – ${formatDate(c.period_end, r.language)}`,
          link: input.template === "payment_receipt" ? `${app}/parent/payments/${c.id}` : (c.razorpay_link_url ?? `${app}/parent/payments`),
        },
      };
    }
    case "monthly_report": {
      const { data } = await db
        .from("monthly_reports")
        .select(`id, period_start, metrics, assignments(students(first_name, parents(profiles(${PROFILE}))))`)
        .eq("id", input.relatedId)
        .maybeSingle();
      const m = data as unknown as { id: string; period_start: string; metrics: Record<string, number | null>; assignments: { students: { first_name: string; parents: { profiles: ProfileRow } } } } | null;
      const r = toRecipient(m?.assignments?.students?.parents?.profiles);
      if (!m || !r) return null;
      const month = new Intl.DateTimeFormat(r.language === "en" ? "en-IN" : "hi-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${m.period_start}T00:00:00+05:30`));
      return {
        recipient: r,
        relatedType: "monthly_report",
        vars: {
          child: m.assignments.students.first_name,
          month,
          attendance: m.metrics.attendance_pct ?? "—",
          homework: m.metrics.homework_pct ?? "—",
          baseline: m.metrics.baseline_pct ?? "—",
          now: m.metrics.latest_pct ?? "—",
          link: `${app}/parent/reports/${m.id}`,
        },
      };
    }
    case "payout_done": {
      const { data } = await db.from("payouts").select(`net_paise, utr, cycle_ref, teachers(profiles(${PROFILE}))`).eq("id", input.relatedId).maybeSingle();
      const p = data as unknown as { net_paise: number; utr: string | null; cycle_ref: string; teachers: { profiles: ProfileRow } } | null;
      const r = toRecipient(p?.teachers?.profiles);
      if (!p || !r) return null;
      return { recipient: r, relatedType: "payout", vars: { teacher: r.name ?? "", amount: formatPaise(p.net_paise, r.language), period: p.cycle_ref, utr: p.utr ?? "—" } };
    }
    case "backup_teacher_assigned":
    case "class_moved_online":
    case "backup_class_teacher": {
      const { data } = await db
        .from("sessions")
        .select(
          `id, scheduled_start, substitute:teachers!sessions_substitute_teacher_id_fkey(profiles(${PROFILE})), ` +
            `assignments(students(first_name, class, parents(profiles(${PROFILE}))), teachers(profiles(${PROFILE})))`,
        )
        .eq("id", input.relatedId)
        .maybeSingle();
      const s = data as unknown as {
        scheduled_start: string;
        substitute: { profiles: ProfileRow } | null;
        assignments: { students: { first_name: string; class: string; parents: { profiles: ProfileRow } }; teachers: { profiles: ProfileRow } };
      } | null;
      if (!s) return null;
      const teacherProfile = s.substitute?.profiles ?? s.assignments.teachers.profiles;
      if (input.template === "backup_class_teacher") {
        const r = toRecipient(s.substitute?.profiles);
        if (!r) return null;
        const cls = catalog.classes.find((c) => c.code === s.assignments.students.class);
        return {
          recipient: r,
          relatedType: "session",
          vars: {
            teacher: r.name ?? "",
            when: formatDateTime(s.scheduled_start, r.language),
            child: s.assignments.students.first_name,
            class: cls ? label(cls, r.language) : s.assignments.students.class,
            link: `${app}/teacher`,
          },
        };
      }
      const r = toRecipient(s.assignments.students.parents.profiles);
      if (!r) return null;
      return {
        recipient: r,
        relatedType: "session",
        vars: {
          child: s.assignments.students.first_name,
          when: formatDateTime(s.scheduled_start, r.language),
          teacher: teacherProfile?.full_name ?? "",
          link: `${app}/parent/classes`,
        },
      };
    }
    case "weekly_summary": {
      const { data } = await db.from("assignments").select(`students(first_name, parents(profiles(${PROFILE})))`).eq("id", input.relatedId).maybeSingle();
      const a = data as unknown as { students: { first_name: string; parents: { profiles: ProfileRow } } } | null;
      const r = toRecipient(a?.students?.parents?.profiles);
      if (!a || !r) return null;
      return { recipient: r, relatedType: "assignment", vars: { child: a.students.first_name } };
    }
    case "teacher_docs_rejected":
    case "teacher_approved": {
      // relatedId = teacher id. Document names and the note come in input.vars.
      const { data } = await db.from("teachers").select(`id, teachers_profile:profiles(${PROFILE})`).eq("id", input.relatedId).maybeSingle();
      const r = toRecipient((data as unknown as { teachers_profile: ProfileRow } | null)?.teachers_profile);
      if (!r) return null;
      return { recipient: r, relatedType: "teacher", vars: { teacher: r.name ?? "", link: `${app}/teacher` } };
    }
    case "generic":
      return null;
  }
}

export async function queueNotification(input: NotifyInput): Promise<void> {
  try {
    const db = createSupabaseAdminClient();
    const resolved = await resolve(db, input);
    if (!resolved) {
      log.warn("notification_unresolved", { template: input.template });
      return;
    }
    const { recipient, relatedType } = resolved;
    const vars = { ...resolved.vars, ...(input.vars ?? {}) };
    const text = renderTemplate(input.template, recipient.language, vars);
    const useApi = (await whatsappApiConfigured()) && recipient.optIn && Boolean(recipient.phone);

    const { data: row, error } = await db
      .from("notification_log")
      .insert({
        profile_id: recipient.profileId,
        recipient_phone: recipient.phone,
        channel: useApi ? "whatsapp" : "manual_whatsapp",
        template: input.template,
        language: recipient.language,
        variables: { ...vars, text },
        status: useApi ? "queued" : "manual_pending",
        related_type: relatedType,
        related_id: input.relatedId,
        dedupe_key: input.dedupeKey,
      })
      .select("id")
      .single();
    if (error) {
      if (error.code !== "23505") log.error("notification_insert_failed", { template: input.template, code: error.code ?? null });
      return;
    }
    if (useApi) await deliverWhatsApp(db, row.id as string);
  } catch (error) {
    log.error("notification_failed", { template: input.template, message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
  }
}

const MAX_ATTEMPTS = 5;

/** Sends one queued WhatsApp row; on failure schedules a retry with exponential backoff. */
export async function deliverWhatsApp(db: SupabaseClient, id: string): Promise<void> {
  const { data } = await db
    .from("notification_log")
    .select("id, recipient_phone, template, language, variables, attempts, status")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.status !== "queued" || !data.recipient_phone) return;
  const result = await sendWhatsAppTemplate({
    phoneE164: data.recipient_phone as string,
    template: data.template as TemplateName,
    language: data.language === "en" ? "en" : "hi",
    vars: data.variables as Record<string, string>,
  });
  const attempts = (data.attempts as number) + 1;
  if (result.ok) {
    await db.from("notification_log").update({ status: "sent", provider_message_id: result.messageId, sent_at: new Date().toISOString(), attempts, error: null }).eq("id", id);
    return;
  }
  const giveUp = !result.retryable || attempts >= MAX_ATTEMPTS;
  await db
    .from("notification_log")
    .update(
      giveUp
        ? // Fall back to a manual wa.me message so the parent still gets it.
          { status: "manual_pending", channel: "manual_whatsapp", attempts, error: result.error }
        : { status: "queued", attempts, error: result.error, next_attempt_at: new Date(Date.now() + 2 ** attempts * 60_000).toISOString() },
    )
    .eq("id", id);
}

/** Cron: retry queued WhatsApp messages whose next attempt is due. */
export async function processWhatsAppQueue(limit = 50): Promise<number> {
  if (!(await whatsappApiConfigured())) return 0;
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("notification_log")
    .select("id")
    .eq("status", "queued")
    .eq("channel", "whatsapp")
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${new Date().toISOString()}`)
    .limit(limit);
  for (const row of data ?? []) await deliverWhatsApp(db, row.id as string);
  return data?.length ?? 0;
}
