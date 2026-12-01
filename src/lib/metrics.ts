/**
 * Progress metrics shown on the parent dashboard, weekly summary and monthly report card.
 * Pure functions so they can be unit tested.
 */

export type MetricSession = { status: string; is_late: boolean; scheduled_start: string; topic_text: string | null };
export type MetricHomework = { completion: "done" | "partial" | "not_done" | "unmarked" };
export type MetricAssessment = { type: "baseline" | "monthly" | "adhoc"; subject: string; score: number; max_score: number; taken_on: string };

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

export function computeMetrics(input: { sessions: MetricSession[]; homework: MetricHomework[]; assessments: MetricAssessment[]; now?: Date }): Metrics {
  const now = (input.now ?? new Date()).toISOString();
  const past = input.sessions.filter((s) => s.scheduled_start <= now && COUNTED.has(s.status));
  const held = past.filter((s) => s.status === "held");
  const late = held.filter((s) => s.is_late).length;
  const marked = input.homework.filter((h) => h.completion !== "unmarked");
  const doneScore = marked.reduce((acc, h) => acc + (h.completion === "done" ? 1 : h.completion === "partial" ? 0.5 : 0), 0);

  const baseline = input.assessments.filter((a) => a.type === "baseline");
  const tests = input.assessments.filter((a) => a.type !== "baseline").sort((a, b) => a.taken_on.localeCompare(b.taken_on));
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
