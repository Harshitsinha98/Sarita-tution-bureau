import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, istDate, istToUtc } from "@/lib/time";

/** KPI numbers for the admin KPI page (PROJECT_SPEC Section 12). Pilot-scale queries. */
export type Kpis = {
  requestsPerWeek: { week: string; count: number }[];
  demoToPaidPct: number | null;
  month2RenewalPct: number | null;
  activeStudents: number;
  /** Active students by mode (home / online / hybrid). */
  activeByMode: { home: number; online: number; hybrid: number };
  /** Classes in the last 30 days taken by a backup teacher ("no missed class"). */
  backupClasses30d: number;
  noShowRatePct: number | null;
  avgResponseHours: number | null;
  replacementRatePct: number | null;
  grossMarginPaise: number;
  feesThisMonthPaise: number;
  payoutsThisMonthPaise: number;
  costPerPaidStudentPaise: number | null;
  adSpendPaise: number;
  newPaidThisMonth: number;
  bySource: { source: string; count: number }[];
  month: string;
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);

export async function loadKpis(db: SupabaseClient): Promise<Kpis> {
  const today = istDate();
  const month = today.slice(0, 7);
  const monthStart = istToUtc(`${month}-01`, "00:00").toISOString();
  const since8w = istToUtc(addDays(today, -55), "00:00").toISOString();
  const since90 = istToUtc(addDays(today, -90), "00:00").toISOString();
  const since30 = istToUtc(addDays(today, -30), "00:00").toISOString();

  const [requests, demos, assignments, cycles, sessions, feedback, replacements, payments, payouts, adSpend] = await Promise.all([
    db.from("requests").select("created_at, utm").gte("created_at", since90),
    db.from("demos").select("request_id, outcome, scheduled_at").gte("scheduled_at", since90).in("outcome", ["liked", "not_liked"]),
    db.from("assignments").select("id, request_id, status, created_at, mode"),
    db.from("billing_cycles").select("assignment_id, cycle_no, status, paid_at, period_end"),
    db.from("sessions").select("status, substitute_teacher_id").gte("scheduled_start", since30).in("status", ["held", "teacher_absent"]),
    db.from("feedback").select("created_at, responded_at").not("responded_at", "is", null).gte("created_at", since90),
    db.from("replacements").select("id").gte("created_at", since90),
    db.from("payments").select("amount_paise, captured_at, status").eq("status", "captured").gte("captured_at", monthStart),
    db.from("payouts").select("net_paise, cycle_ref").like("cycle_ref", `${month.slice(0, 4)}%`),
    db.from("app_settings").select("value").eq("key", "ad_spend").maybeSingle(),
  ]);

  // Requests per ISO week (8 weeks).
  const weeks = new Map<string, number>();
  for (let i = 7; i >= 0; i--) weeks.set(addDays(today, -7 * i - ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7)), 0);
  const weekStarts = [...weeks.keys()];
  for (const r of (requests.data ?? []).filter((x) => x.created_at >= since8w)) {
    const d = istDate(new Date(r.created_at as string));
    const ws = [...weekStarts].reverse().find((w) => d >= w);
    if (ws) weeks.set(ws, (weeks.get(ws) ?? 0) + 1);
  }

  const paidCycles = (cycles.data ?? []).filter((c) => c.status === "paid" || c.status === "partially_refunded");
  const paidAssignments = new Set(paidCycles.map((c) => c.assignment_id as string));
  const requestPaid = new Set((assignments.data ?? []).filter((a) => paidAssignments.has(a.id as string)).map((a) => a.request_id as string));
  const demoRequests = new Set((demos.data ?? []).map((d) => d.request_id as string));
  const demoPaid = [...demoRequests].filter((r) => requestPaid.has(r)).length;

  const cycle1Ended = paidCycles.filter((c) => c.cycle_no === 1 && (c.period_end as string) < today).map((c) => c.assignment_id as string);
  const renewed = cycle1Ended.filter((aid) => paidCycles.some((c) => c.assignment_id === aid && c.cycle_no === 2)).length;

  const held = (sessions.data ?? []).filter((s) => s.status === "held").length;
  const absent = (sessions.data ?? []).filter((s) => s.status === "teacher_absent").length;

  const responses = (feedback.data ?? []).map((f) => (Date.parse(f.responded_at as string) - Date.parse(f.created_at as string)) / 3600000);
  const avgResponseHours = responses.length ? Math.round((responses.reduce((a, b) => a + b, 0) / responses.length) * 10) / 10 : null;

  const startedRecently = (assignments.data ?? []).filter((a) => (a.created_at as string) >= since90).length;
  const fees = (payments.data ?? []).reduce((s, p) => s + (p.amount_paise as number), 0);
  const payoutSum = (payouts.data ?? []).filter((p) => (p.cycle_ref as string).startsWith(month) || (p.cycle_ref as string).includes("-W")).reduce((s, p) => s + (p.net_paise as number), 0);
  const newPaid = paidCycles.filter((c) => c.cycle_no === 1 && c.paid_at && (c.paid_at as string) >= monthStart).length;
  const spend = Number(((adSpend.data?.value ?? {}) as Record<string, number>)[month] ?? 0);

  const sources = new Map<string, number>();
  for (const r of requests.data ?? []) {
    const src = ((r.utm as Record<string, string> | null)?.utm_source || (r.utm as Record<string, string> | null)?.ref || "direct").slice(0, 40);
    sources.set(src, (sources.get(src) ?? 0) + 1);
  }

  return {
    requestsPerWeek: [...weeks.entries()].map(([week, count]) => ({ week, count })),
    demoToPaidPct: pct(demoPaid, demoRequests.size),
    month2RenewalPct: pct(renewed, cycle1Ended.length),
    activeStudents: (assignments.data ?? []).filter((a) => a.status === "active").length,
    activeByMode: {
      home: (assignments.data ?? []).filter((a) => a.status === "active" && a.mode === "home").length,
      online: (assignments.data ?? []).filter((a) => a.status === "active" && a.mode === "online").length,
      hybrid: (assignments.data ?? []).filter((a) => a.status === "active" && a.mode === "hybrid").length,
    },
    backupClasses30d: (sessions.data ?? []).filter((x) => x.status === "held" && x.substitute_teacher_id).length,
    noShowRatePct: pct(absent, held + absent),
    avgResponseHours,
    replacementRatePct: pct(replacements.data?.length ?? 0, startedRecently),
    grossMarginPaise: fees - payoutSum,
    feesThisMonthPaise: fees,
    payoutsThisMonthPaise: payoutSum,
    costPerPaidStudentPaise: newPaid > 0 ? Math.round(spend / newPaid) : null,
    adSpendPaise: spend,
    newPaidThisMonth: newPaid,
    bySource: [...sources.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
    month,
  };
}
