/**
 * Pure helpers for the admin mission-control dashboard (no I/O, unit-tested).
 * Times are compared as ISO strings; days and months are IST.
 */
import { IST_OFFSET_MS } from "@/lib/time";

export type SessionLite = {
  scheduledStart: string;
  scheduledEnd: string;
  status: string;
  isLate: boolean;
  arrivalAt: string | null;
  substitute: boolean;
};

export type LiveState =
  "upcoming" | "live" | "held" | "late" | "waiting" | "absent" | "student_absent" | "cancelled";

/** One class's state right now, as the operations team needs to see it. */
export function liveState(s: SessionLite, nowIso: string, noShowMin: number): LiveState {
  if (s.status === "cancelled" || s.status === "rescheduled") return "cancelled";
  if (s.status === "teacher_absent") return "absent";
  if (s.status === "student_absent") return "student_absent";
  if (s.status === "held") return s.isLate ? "late" : "held";
  // Scheduled: arrived (class running), not started yet, or overdue.
  if (nowIso < s.scheduledStart) return "upcoming";
  if (s.arrivalAt) return s.isLate ? "late" : "live";
  const overdue = new Date(Date.parse(s.scheduledStart) + noShowMin * 60_000).toISOString();
  return nowIso >= overdue ? "absent" : "waiting";
}

/** IST calendar date (YYYY-MM-DD) of an ISO timestamp. */
export function istDay(iso: string): string {
  return new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Held vs missed classes per IST day for the last `days` days ending `today` (inclusive). */
export function dailyClasses(
  sessions: { scheduledStart: string; status: string }[],
  today: string,
  days: number,
): { date: string; held: number; missed: number }[] {
  const out = new Map<string, { held: number; missed: number }>();
  const base = Date.parse(`${today}T00:00:00Z`);
  for (let i = days - 1; i >= 0; i--)
    out.set(new Date(base - i * 86_400_000).toISOString().slice(0, 10), { held: 0, missed: 0 });
  for (const s of sessions) {
    const bucket = out.get(istDay(s.scheduledStart));
    if (!bucket) continue;
    if (s.status === "held" || s.status === "student_absent") bucket.held += 1;
    else if (s.status === "teacher_absent") bucket.missed += 1;
  }
  return [...out.entries()].map(([date, v]) => ({ date, ...v }));
}

/** Money collected per IST month for the last `months` months ending in `today`'s month. */
export function monthlyRevenue(
  payments: { amountPaise: number; capturedAt: string }[],
  today: string,
  months: number,
): { month: string; paise: number }[] {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  const totals = new Map(keys.map((k) => [k, 0]));
  for (const p of payments) {
    const key = istDay(p.capturedAt).slice(0, 7);
    if (totals.has(key)) totals.set(key, (totals.get(key) ?? 0) + p.amountPaise);
  }
  return keys.map((month) => ({ month, paise: totals.get(month) ?? 0 }));
}

export const FUNNEL_STAGES = ["new", "matched", "demo", "paid", "active"] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

/**
 * Request pipeline as a funnel: a request counts in every stage it has reached, so each bar is
 * "how many got at least this far". Cancelled and churned requests count only as "new".
 */
export function funnel(statuses: string[]): { stage: FunnelStage; count: number }[] {
  const reach: Record<string, number> = {
    new: 0,
    matched: 1,
    demo_scheduled: 2,
    demo_done: 2,
    paid: 3,
    active: 4,
    at_risk: 4,
  };
  const counts = [0, 0, 0, 0, 0];
  for (const status of statuses) {
    const level = reach[status] ?? 0;
    for (let i = 0; i <= level; i++) counts[i]! += 1;
  }
  return FUNNEL_STAGES.map((stage, i) => ({ stage, count: counts[i]! }));
}

/** Step-to-step conversion in %, or null when the earlier stage is empty. */
export function conversion(from: number, to: number): number | null {
  return from > 0 ? Math.round((to / from) * 100) : null;
}

export type TeacherStat = {
  id: string;
  name: string;
  held: number;
  absent: number;
  late: number;
  rating: number | null;
};

/** Teachers ranked by classes held, with their reliability (share of classes not missed or late). */
export function teacherBoard(
  rows: { teacherId: string; name: string; rating: number | null; status: string; isLate: boolean }[],
  limit: number,
): (TeacherStat & { reliabilityPct: number })[] {
  const by = new Map<string, TeacherStat>();
  for (const r of rows) {
    const t = by.get(r.teacherId) ?? {
      id: r.teacherId,
      name: r.name,
      held: 0,
      absent: 0,
      late: 0,
      rating: r.rating,
    };
    if (r.status === "held") t.held += 1;
    if (r.status === "teacher_absent") t.absent += 1;
    if (r.status === "held" && r.isLate) t.late += 1;
    by.set(r.teacherId, t);
  }
  return [...by.values()]
    .filter((t) => t.held + t.absent > 0)
    .map((t) => ({ ...t, reliabilityPct: Math.round(((t.held - t.late) / (t.held + t.absent)) * 100) }))
    .sort((a, b) => b.held - a.held || b.reliabilityPct - a.reliabilityPct)
    .slice(0, limit);
}

/** Initials for a person's name ("Priya Sharma" -> "PS"); used where full names are not needed. */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0]![0]! + (parts.length > 1 ? parts[parts.length - 1]![0]! : "")).toUpperCase();
}

/** Percentage change from `before` to `after`, or null when there is no baseline. */
export function trendPct(before: number, after: number): number | null {
  if (before <= 0) return null;
  return Math.round(((after - before) / before) * 100);
}
