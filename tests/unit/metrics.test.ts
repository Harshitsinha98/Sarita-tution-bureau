import { describe, expect, it } from "vitest";
import { addMonths, computeMetrics, progressPoints, resultGuarantee, type MetricAssessment } from "@/lib/metrics";

const now = new Date("2026-12-31T12:00:00Z");
const session = (status: string, is_late = false, topic: string | null = null) => ({ status, is_late, scheduled_start: "2026-12-10T11:30:00Z", topic_text: topic });

describe("computeMetrics", () => {
  it("attendance, punctuality, homework and baseline vs now", () => {
    const a: MetricAssessment[] = [
      { type: "baseline", subject: "maths", score: 8, max_score: 20, taken_on: "2026-12-01" },
      { type: "monthly", subject: "maths", score: 30, max_score: 50, taken_on: "2026-12-28" },
    ];
    const m = computeMetrics({
      now,
      sessions: [session("held", false, "Fractions"), session("held", true, "Decimals"), session("held"), session("teacher_absent"), session("rescheduled"), { ...session("scheduled"), scheduled_start: "2027-01-05T11:30:00Z" }],
      homework: [{ completion: "done" }, { completion: "partial" }, { completion: "not_done" }, { completion: "unmarked" }],
      assessments: a,
    });
    expect(m).toMatchObject({
      classes_planned: 4,
      classes_held: 3,
      teacher_absent: 1,
      late_count: 1,
      attendance_pct: 75,
      on_time_pct: 67,
      homework_done: 1,
      homework_total: 3,
      homework_pct: 50,
      baseline_pct: 40,
      latest_pct: 60,
      improvement_pts: 20,
      verified_scores: false,
      topics: ["Fractions", "Decimals"],
    });
  });

  it("returns nulls when there is no data", () => {
    const m = computeMetrics({ sessions: [], homework: [], assessments: [], now });
    expect(m.attendance_pct).toBeNull();
    expect(m.homework_pct).toBeNull();
    expect(m.improvement_pts).toBeNull();
  });
});

describe("progressPoints", () => {
  it("baseline first, then each test date averaged", () => {
    const pts = progressPoints(
      [
        { type: "monthly", subject: "maths", score: 15, max_score: 20, taken_on: "2026-12-20" },
        { type: "monthly", subject: "science", score: 5, max_score: 10, taken_on: "2026-12-20" },
        { type: "baseline", subject: "maths", score: 10, max_score: 20, taken_on: "2026-12-01" },
      ],
      (d) => d.slice(5),
      "Start",
    );
    expect(pts).toEqual([
      { label: "Start", value: 50 },
      { label: "12-20", value: 63 },
    ]);
  });
});

describe("Sarita neutral tests", () => {
  const a = (o: Partial<MetricAssessment>): MetricAssessment => ({ type: "monthly", subject: "maths", score: 10, max_score: 20, taken_on: "2027-01-01", ...o });

  it("win over teacher-entered marks for baseline and latest", () => {
    const m = computeMetrics({
      sessions: [],
      homework: [],
      assessments: [
        a({ type: "baseline", score: 12, taken_on: "2026-12-01", source: "teacher" }),
        a({ type: "baseline", score: 8, taken_on: "2026-12-02", source: "sarita" }),
        a({ score: 19, taken_on: "2027-02-01", source: "teacher" }),
        a({ score: 12, taken_on: "2027-01-15", source: "sarita" }),
      ],
    });
    expect([m.baseline_pct, m.latest_pct, m.improvement_pts, m.verified_scores]).toEqual([40, 60, 20, true]);
  });
});

describe("result guarantee", () => {
  const base = { startedOn: "2026-12-15", months: 3, minPts: 10, lastPaidCycleAmountPaise: 250000, commissionPct: 15 };
  const t = (type: "baseline" | "monthly", score: number, taken_on: string, source: "sarita" | "teacher" = "sarita"): MetricAssessment => ({
    type, subject: "maths", score, max_score: 20, taken_on, source,
  });

  it("needs a Sarita baseline", () => {
    expect(resultGuarantee({ ...base, today: "2027-04-01", assessments: [t("baseline", 8, "2026-12-15", "teacher")] }).state).toBe("no_baseline");
  });

  it("waits until the check date, then asks for a test", () => {
    const assessments = [t("baseline", 8, "2026-12-15"), t("monthly", 10, "2027-02-01")];
    expect(resultGuarantee({ ...base, today: "2027-03-01", assessments })).toEqual({ state: "too_early", checkFrom: "2027-03-15" });
    expect(resultGuarantee({ ...base, today: "2027-03-20", assessments })).toEqual({ state: "needs_test", checkFrom: "2027-03-15" });
  });

  it("is met at +10 points and credits the commission below that", () => {
    const met = resultGuarantee({ ...base, today: "2027-03-20", assessments: [t("baseline", 8, "2026-12-15"), t("monthly", 10, "2027-03-16")] });
    expect(met).toEqual({ state: "met", baselinePct: 40, latestPct: 50, improvementPts: 10 });
    const notMet = resultGuarantee({ ...base, today: "2027-03-20", assessments: [t("baseline", 8, "2026-12-15"), t("monthly", 9, "2027-03-16")] });
    // 15% of ₹2,500 = ₹375 back to the parent, from Sarita's share only.
    expect(notMet).toEqual({ state: "not_met", baselinePct: 40, latestPct: 45, improvementPts: 5, creditPaise: 37500 });
  });

  it("ignores teacher-entered tests", () => {
    const r = resultGuarantee({ ...base, today: "2027-03-20", assessments: [t("baseline", 8, "2026-12-15"), t("monthly", 20, "2027-03-16", "teacher")] });
    expect(r.state).toBe("needs_test");
  });

  it("adds months, clamping to the month end", () => {
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 3)).toBe("2027-03-15");
  });
});
