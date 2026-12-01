import { describe, expect, it } from "vitest";
import { computeMetrics, progressPoints, type MetricAssessment } from "@/lib/metrics";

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
