/**
 * Progress metrics shown on the parent dashboard, weekly summary and monthly report card.
 * Pure functions so they can be unit tested.
 */

export type MetricSession = { status: string; is_late: boolean; scheduled_start: string; topic_text: string | null };
export type MetricHomework = { completion: "done" | "partial" | "not_done" | "unmarked" };
export type MetricAssessment = {
  type: "baseline" | "monthly" | "adhoc";
  subject: string;
  score: number;
  max_score: number;
  taken_on: string;
  /** "sarita" = neutral test taken by Sarita staff; "teacher" = entered by the teacher. */
  source?: "teacher" | "sarita";
};

export type Metrics = {
  classes_planned: number;
  classes_held: number;
  teacher_absent: number;
  late_count: number;
  attendance_pct: number | null;
  on_time_pct: number | null;
  homework_done: number;
  homework_total: number;
  homework_pct: number | null;
  baseline_pct: number | null;
  latest_pct: number | null;
  improvement_pts: number | null;
  /** True when baseline and latest both come from Sarita neutral tests. */
  verified_scores: boolean;
  topics: string[];
};

const COUNTED = new Set(["held", "student_absent", "teacher_absent"]);

function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

function avgPct(items: MetricAssessment[]): number | null {
  if (items.length === 0) return null;
  const sum = items.reduce((acc, a) => acc + (Number(a.score) / Number(a.max_score)) * 100, 0);
  return Math.round(sum / items.length);
}

function earliestDate(items: MetricAssessment[]): MetricAssessment[] {
  const first = [...items].sort((a, b) => a.taken_on.localeCompare(b.taken_on))[0]?.taken_on;
  return items.filter((a) => a.taken_on === first);
}

export function computeMetrics(input: { sessions: MetricSession[]; homework: MetricHomework[]; assessments: MetricAssessment[]; now?: Date }): Metrics {
  const now = (input.now ?? new Date()).toISOString();
  const past = input.sessions.filter((s) => s.scheduled_start <= now && COUNTED.has(s.status));
  const held = past.filter((s) => s.status === "held");
  const late = held.filter((s) => s.is_late).length;
  const marked = input.homework.filter((h) => h.completion !== "unmarked");
  const doneScore = marked.reduce((acc, h) => acc + (h.completion === "done" ? 1 : h.completion === "partial" ? 0.5 : 0), 0);

  // Sarita neutral tests win over teacher-entered marks when both exist.
  const sarita = input.assessments.filter((a) => a.source === "sarita");
  const saritaBaseline = sarita.filter((a) => a.type === "baseline");
  const saritaTests = sarita.filter((a) => a.type !== "baseline");
  const baseline = saritaBaseline.length ? earliestDate(saritaBaseline) : input.assessments.filter((a) => a.type === "baseline");
  const tests = (saritaTests.length ? saritaTests : input.assessments.filter((a) => a.type !== "baseline")).sort((a, b) =>
    a.taken_on.localeCompare(b.taken_on),
  );
  const latestDate = tests.at(-1)?.taken_on;
  const latest = latestDate ? tests.filter((a) => a.taken_on === latestDate) : [];
  const baselinePct = avgPct(baseline);
  const latestPct = avgPct(latest);

  const topics = [...new Set(held.map((s) => s.topic_text?.trim()).filter((x): x is string => Boolean(x)))];

  return {
    classes_planned: past.length,
    classes_held: held.length,
    teacher_absent: past.filter((s) => s.status === "teacher_absent").length,
    late_count: late,
    attendance_pct: pct(held.length, past.length),
    on_time_pct: pct(held.length - late, held.length),
    homework_done: marked.filter((h) => h.completion === "done").length,
    homework_total: marked.length,
    homework_pct: marked.length ? Math.round((doneScore / marked.length) * 100) : null,
    baseline_pct: baselinePct,
    latest_pct: latestPct,
    improvement_pts: baselinePct !== null && latestPct !== null ? latestPct - baselinePct : null,
    verified_scores: saritaBaseline.length > 0 && saritaTests.length > 0,
    topics,
  };
}

/** Chart points: baseline first, then the average of each test date. */
export function progressPoints(assessments: MetricAssessment[], formatLabel: (date: string) => string, baselineLabel: string) {
  const points: { label: string; value: number }[] = [];
  const base = avgPct(assessments.filter((a) => a.type === "baseline"));
  if (base !== null) points.push({ label: baselineLabel, value: base });
  const byDate = new Map<string, MetricAssessment[]>();
  for (const a of assessments.filter((x) => x.type !== "baseline")) byDate.set(a.taken_on, [...(byDate.get(a.taken_on) ?? []), a]);
  for (const [date, items] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6)) {
    points.push({ label: formatLabel(date), value: avgPct(items)! });
  }
  return points;
}

export type GuaranteeStatus =
  | { state: "no_baseline" }
  | { state: "too_early"; checkFrom: string }
  | { state: "needs_test"; checkFrom: string }
  | { state: "met"; baselinePct: number; latestPct: number; improvementPts: number }
  | { state: "not_met"; baselinePct: number; latestPct: number; improvementPts: number; creditPaise: number };

/**
 * Result guarantee [CONFIRM WITH CA/LAWYER]: after `months` from the start, compare the first
 * Sarita baseline test with the latest Sarita monthly test taken on or after the check date.
 * If the improvement is below `minPts` percentage points, Sarita credits back its own commission
 * for the latest paid month. Teacher pay is never touched. Only Sarita (neutral) tests count.
 */
export function resultGuarantee(input: {
  assessments: MetricAssessment[];
  startedOn: string; // YYYY-MM-DD (IST)
  today: string; // YYYY-MM-DD (IST)
  months: number;
  minPts: number;
  lastPaidCycleAmountPaise: number;
  commissionPct: number;
}): GuaranteeStatus {
  const sarita = input.assessments.filter((a) => a.source === "sarita");
  const base = sarita.filter((a) => a.type === "baseline");
  if (base.length === 0) return { state: "no_baseline" };
  const checkFrom = addMonths(input.startedOn, input.months);
  const after = sarita.filter((a) => a.type !== "baseline" && a.taken_on >= checkFrom).sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  if (after.length === 0) return input.today < checkFrom ? { state: "too_early", checkFrom } : { state: "needs_test", checkFrom };
  const lastDate = after.at(-1)!.taken_on;
  const baselinePct = avgPct(earliestDate(base))!;
  const latestPct = avgPct(after.filter((a) => a.taken_on === lastDate))!;
  const improvementPts = latestPct - baselinePct;
  if (improvementPts >= input.minPts) return { state: "met", baselinePct, latestPct, improvementPts };
  const creditPaise = Math.round((input.lastPaidCycleAmountPaise * input.commissionPct) / 100);
  return { state: "not_met", baselinePct, latestPct, improvementPts, creditPaise };
}

/** "2026-01-31" + 1 month = "2026-02-28" (clamped to the month end). */
export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
