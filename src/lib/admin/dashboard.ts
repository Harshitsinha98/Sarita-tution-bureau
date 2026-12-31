import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, istDate, istDayBounds, istToUtc } from "@/lib/time";
import {
  conversion,
  dailyClasses,
  funnel,
  liveState,
  monthlyRevenue,
  teacherBoard,
  trendPct,
  type LiveState,
} from "./dashboard-math";

/** Everything the admin mission-control page shows. One round of parallel queries, pilot scale. */
export type Dashboard = {
  ok: boolean;
  today: string;
  counts: {
    newRequests: number;
    activeStudents: number;
    openAlerts: number;
    pendingMessages: number;
    payoutsPending: number;
    teachersPending: number;
  };
  classesToday: {
    id: string;
    start: string;
    end: string;
    child: string;
    className: string;
    teacher: string;
    mode: "home" | "online";
    state: LiveState;
    backup: boolean;
    confirmation: string;
  }[];
  todayStats: Record<"total" | "done" | "live" | "upcoming" | "problems", number>;
  classes14d: { date: string; held: number; missed: number }[];
  heldThisWeek: number;
  heldTrendPct: number | null;
  requests30d: number;
  requestsTrendPct: number | null;
  requestsDaily: number[];
  funnel: { stage: string; count: number; conversionPct: number | null }[];
  revenue6m: { month: string; paise: number }[];
  collectedThisMonthPaise: number;
  revenueTrendPct: number | null;
  duePaise: number;
  overdueCycles: number;
  alerts: {
    id: string;
    type: string;
    severity: "low" | "medium" | "high";
    createdAt: string;
    dueBy: string | null;
  }[];
  alertsBySeverity: Record<"high" | "medium" | "low", number>;
  teachers: {
    id: string;
    name: string;
    held: number;
    absent: number;
    late: number;
    rating: number | null;
    reliabilityPct: number;
  }[];
  areas: { name: string; count: number }[];
  noShowMin: number;
};

type Rel<T> = T | T[] | null;
const one = <T>(v: Rel<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export async function loadDashboard(db: SupabaseClient, locale: "hi" | "en"): Promise<Dashboard> {
  const today = istDate();
  const nowIso = new Date().toISOString();
  const { start: todayStart, end: todayEnd } = istDayBounds(today);
  const since30 = istToUtc(addDays(today, -29), "00:00").toISOString();
  const since60 = istToUtc(addDays(today, -59), "00:00").toISOString();
  const months6 = istToUtc(
    `${addDays(`${today.slice(0, 7)}-01`, -160).slice(0, 7)}-01`,
    "00:00",
  ).toISOString();
  const head = { count: "exact" as const, head: true };

  const [
    sessions,
    requests,
    payments,
    cycles,
    alerts,
    teachersPending,
    newRequests,
    active,
    messages,
    payouts,
    noShow,
  ] = await Promise.all([
    db
      .from("sessions")
      .select(
        "id, scheduled_start, scheduled_end, status, is_late, arrival_at, mode, substitute_teacher_id, parent_confirmation, " +
          "assignments(teacher_id, students(first_name, class), teachers(rating_avg, profiles(full_name)))",
      )
      .gte("scheduled_start", since30)
      .lt("scheduled_start", todayEnd.toISOString())
      .order("scheduled_start")
      .limit(5000),
    db
      .from("requests")
      .select("status, created_at, localities(name_en, name_hi)")
      .gte("created_at", since60)
      .limit(5000),
    db
      .from("payments")
      .select("amount_paise, captured_at")
      .eq("status", "captured")
      .gte("captured_at", months6)
      .limit(5000),
    db
      .from("billing_cycles")
      .select("amount_paise, credit_applied_paise, status")
      .in("status", ["due", "overdue"])
      .limit(5000),
    db
      .from("alerts")
      .select("id, type, severity, created_at, due_by")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(200),
    db
      .from("teachers")
      .select("id", head)
      .in("status", ["applied", "documents_verified", "interview_or_demo_done"]),
    db.from("requests").select("id", head).eq("status", "new"),
    db.from("assignments").select("id", head).eq("status", "active"),
    db.from("notification_log").select("id", head).eq("status", "manual_pending"),
    db.from("payouts").select("id", head).eq("status", "pending"),
    db.from("app_settings").select("value").eq("key", "no_show_alert_min").maybeSingle(),
  ]);

  const noShowMin = Number(noShow.data?.value ?? 30) || 30;
  type S = {
    id: string;
    scheduled_start: string;
    scheduled_end: string;
    status: string;
    is_late: boolean;
    arrival_at: string | null;
    mode: "home" | "online";
    substitute_teacher_id: string | null;
    parent_confirmation: string;
    assignments: Rel<{
      teacher_id: string;
      students: Rel<{ first_name: string; class: string }>;
      teachers: Rel<{ rating_avg: number | null; profiles: Rel<{ full_name: string | null }> }>;
    }>;
  };
  const rows = (sessions.data ?? []) as unknown as S[];

  const todayRows = rows.filter((r) => r.scheduled_start >= todayStart.toISOString());
  const classesToday = todayRows.map((r) => {
    const a = one(r.assignments);
    const teacher = one(a?.teachers ?? null);
    return {
      id: r.id,
      start: r.scheduled_start,
      end: r.scheduled_end,
      child: one(a?.students ?? null)?.first_name ?? "—",
      className: one(a?.students ?? null)?.class ?? "",
      teacher: one(teacher?.profiles ?? null)?.full_name ?? "—",
      mode: r.mode,
      state: liveState(
        {
          scheduledStart: r.scheduled_start,
          scheduledEnd: r.scheduled_end,
          status: r.status,
          isLate: r.is_late,
          arrivalAt: r.arrival_at,
          substitute: Boolean(r.substitute_teacher_id),
        },
        nowIso,
        noShowMin,
      ),
      backup: Boolean(r.substitute_teacher_id),
      confirmation: r.parent_confirmation,
    };
  });
  const todayStats = {
    total: classesToday.filter((c) => c.state !== "cancelled").length,
    done: classesToday.filter((c) => c.state === "held" || c.state === "late" || c.state === "student_absent")
      .length,
    live: classesToday.filter((c) => c.state === "live").length,
    upcoming: classesToday.filter((c) => c.state === "upcoming" || c.state === "waiting").length,
    problems: classesToday.filter((c) => c.state === "absent" || c.state === "late").length,
  };

  const classes14d = dailyClasses(
    rows.map((r) => ({ scheduledStart: r.scheduled_start, status: r.status })),
    today,
    14,
  );
  const heldThisWeek = classes14d.slice(7).reduce((s, d) => s + d.held, 0);
  const heldLastWeek = classes14d.slice(0, 7).reduce((s, d) => s + d.held, 0);

  type R = { status: string; created_at: string; localities: Rel<{ name_en: string; name_hi: string }> };
  const reqRows = (requests.data ?? []) as unknown as R[];
  const recent = reqRows.filter((r) => r.created_at >= since30);
  const previous = reqRows.filter((r) => r.created_at < since30);
  const requestsDaily = dailyClasses(
    recent.map((r) => ({ scheduledStart: r.created_at, status: "held" })),
    today,
    30,
  ).map((d) => d.held);
  const stages = funnel(recent.map((r) => r.status));
  const areaCounts = new Map<string, number>();
  for (const r of reqRows) {
    const loc = one(r.localities);
    const name = loc ? (locale === "hi" ? loc.name_hi : loc.name_en) : null;
    if (name) areaCounts.set(name, (areaCounts.get(name) ?? 0) + 1);
  }

  const revenue6m = monthlyRevenue(
    ((payments.data ?? []) as { amount_paise: number; captured_at: string }[]).map((p) => ({
      amountPaise: p.amount_paise,
      capturedAt: p.captured_at,
    })),
    today,
    6,
  );
  const cycleRows = (cycles.data ?? []) as {
    amount_paise: number;
    credit_applied_paise: number | null;
    status: string;
  }[];

  type A = {
    id: string;
    type: string;
    severity: "low" | "medium" | "high";
    created_at: string;
    due_by: string | null;
  };
  const alertRows = (alerts.data ?? []) as A[];
  const rank = { high: 0, medium: 1, low: 2 };

  const board = teacherBoard(
    rows
      .filter((r) => !r.substitute_teacher_id)
      .map((r) => {
        const a = one(r.assignments);
        const teacher = one(a?.teachers ?? null);
        return {
          teacherId: a?.teacher_id ?? "unknown",
          name: one(teacher?.profiles ?? null)?.full_name ?? "—",
          rating: teacher?.rating_avg ?? null,
          status: r.status,
          isLate: r.is_late,
        };
      }),
    5,
  );

  const count = (r: { count: number | null }) => r.count ?? 0;
  return {
    ok: !sessions.error && !requests.error,
    today,
    counts: {
      newRequests: count(newRequests),
      activeStudents: count(active),
      openAlerts: alertRows.length,
      pendingMessages: count(messages),
      payoutsPending: count(payouts),
      teachersPending: count(teachersPending),
    },
    classesToday,
    todayStats,
    classes14d,
    heldThisWeek,
    heldTrendPct: trendPct(heldLastWeek, heldThisWeek),
    requests30d: recent.length,
    requestsTrendPct: trendPct(previous.length, recent.length),
    requestsDaily,
    funnel: stages.map((s, i) => ({
      ...s,
      conversionPct: i === 0 ? null : conversion(stages[i - 1]!.count, s.count),
    })),
    revenue6m,
    collectedThisMonthPaise: revenue6m.at(-1)?.paise ?? 0,
    revenueTrendPct: trendPct(revenue6m.at(-2)?.paise ?? 0, revenue6m.at(-1)?.paise ?? 0),
    duePaise: cycleRows.reduce((s, c) => s + Math.max(0, c.amount_paise - (c.credit_applied_paise ?? 0)), 0),
    overdueCycles: cycleRows.filter((c) => c.status === "overdue").length,
    alerts: alertRows
      .slice()
      .sort((a, b) => rank[a.severity] - rank[b.severity] || b.created_at.localeCompare(a.created_at))
      .slice(0, 6)
      .map((a) => ({
        id: a.id,
        type: a.type,
        severity: a.severity,
        createdAt: a.created_at,
        dueBy: a.due_by,
      })),
    alertsBySeverity: {
      high: alertRows.filter((a) => a.severity === "high").length,
      medium: alertRows.filter((a) => a.severity === "medium").length,
      low: alertRows.filter((a) => a.severity === "low").length,
    },
    teachers: board,
    areas: [...areaCounts.entries()]
      .map(([name, c]) => ({ name, count: c }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    noShowMin,
  };
}
