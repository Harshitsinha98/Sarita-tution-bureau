import { describe, expect, it } from "vitest";
import {
  conversion,
  dailyClasses,
  funnel,
  initials,
  istDay,
  liveState,
  monthlyRevenue,
  teacherBoard,
  trendPct,
} from "@/lib/admin/dashboard-math";

const base = {
  scheduledStart: "2026-12-31T11:30:00.000Z",
  scheduledEnd: "2026-12-31T12:30:00.000Z",
  isLate: false,
  arrivalAt: null,
  substitute: false,
};

describe("liveState", () => {
  it("follows a scheduled class through the day", () => {
    expect(liveState({ ...base, status: "scheduled" }, "2026-12-31T11:00:00.000Z", 30)).toBe("upcoming");
    expect(liveState({ ...base, status: "scheduled" }, "2026-12-31T11:40:00.000Z", 30)).toBe("waiting");
    expect(liveState({ ...base, status: "scheduled" }, "2026-12-31T12:00:00.000Z", 30)).toBe("absent");
    expect(
      liveState(
        { ...base, status: "scheduled", arrivalAt: "2026-12-31T11:31:00.000Z" },
        "2026-12-31T11:40:00.000Z",
        30,
      ),
    ).toBe("live");
    expect(
      liveState(
        { ...base, status: "scheduled", arrivalAt: "2026-12-31T11:45:00.000Z", isLate: true },
        "2026-12-31T11:50:00.000Z",
        30,
      ),
    ).toBe("late");
  });

  it("uses the final status once a class is marked", () => {
    expect(liveState({ ...base, status: "held" }, "2026-12-31T13:00:00.000Z", 30)).toBe("held");
    expect(liveState({ ...base, status: "held", isLate: true }, "2026-12-31T13:00:00.000Z", 30)).toBe("late");
    expect(liveState({ ...base, status: "teacher_absent" }, "2026-12-31T13:00:00.000Z", 30)).toBe("absent");
    expect(liveState({ ...base, status: "student_absent" }, "2026-12-31T13:00:00.000Z", 30)).toBe(
      "student_absent",
    );
    expect(liveState({ ...base, status: "cancelled" }, "2026-12-31T11:00:00.000Z", 30)).toBe("cancelled");
    expect(liveState({ ...base, status: "rescheduled" }, "2026-12-31T11:00:00.000Z", 30)).toBe("cancelled");
  });
});

describe("IST buckets", () => {
  it("puts a late-evening UTC time on the next IST day", () => {
    expect(istDay("2026-12-30T19:00:00.000Z")).toBe("2026-12-31");
    expect(istDay("2026-12-30T18:00:00.000Z")).toBe("2026-12-30");
  });

  it("counts held and missed classes per day and keeps empty days", () => {
    const days = dailyClasses(
      [
        { scheduledStart: "2026-12-31T11:30:00.000Z", status: "held" },
        { scheduledStart: "2026-12-31T12:30:00.000Z", status: "teacher_absent" },
        { scheduledStart: "2026-12-30T11:30:00.000Z", status: "student_absent" },
        { scheduledStart: "2026-12-30T11:30:00.000Z", status: "cancelled" },
        { scheduledStart: "2026-12-01T11:30:00.000Z", status: "held" },
      ],
      "2026-12-31",
      3,
    );
    expect(days).toEqual([
      { date: "2026-12-29", held: 0, missed: 0 },
      { date: "2026-12-30", held: 1, missed: 0 },
      { date: "2026-12-31", held: 1, missed: 1 },
    ]);
  });

  it("sums captured payments per IST month across a year boundary", () => {
    const months = monthlyRevenue(
      [
        { amountPaise: 200000, capturedAt: "2026-12-05T06:00:00.000Z" },
        { amountPaise: 150000, capturedAt: "2026-11-30T20:00:00.000Z" }, // 1 Dec in IST
        { amountPaise: 100000, capturedAt: "2026-10-10T06:00:00.000Z" },
        { amountPaise: 999, capturedAt: "2025-01-01T06:00:00.000Z" },
      ],
      "2027-01-02",
      4,
    );
    expect(months).toEqual([
      { month: "2026-10", paise: 100000 },
      { month: "2026-11", paise: 0 },
      { month: "2026-12", paise: 350000 },
      { month: "2027-01", paise: 0 },
    ]);
  });
});

describe("funnel", () => {
  it("counts each request in every stage it reached", () => {
    const stages = funnel(["new", "new", "matched", "demo_done", "paid", "active", "at_risk", "cancelled"]);
    expect(stages).toEqual([
      { stage: "new", count: 8 },
      { stage: "matched", count: 5 },
      { stage: "demo", count: 4 },
      { stage: "paid", count: 3 },
      { stage: "active", count: 2 },
    ]);
    expect(conversion(8, 5)).toBe(63);
    expect(conversion(0, 0)).toBeNull();
  });
});

describe("teacherBoard", () => {
  it("ranks by classes held and computes reliability", () => {
    const rows = [
      ...Array.from({ length: 8 }, () => ({
        teacherId: "a",
        name: "Priya Sharma",
        rating: 4.8,
        status: "held",
        isLate: false,
      })),
      { teacherId: "a", name: "Priya Sharma", rating: 4.8, status: "held", isLate: true },
      { teacherId: "a", name: "Priya Sharma", rating: 4.8, status: "teacher_absent", isLate: false },
      ...Array.from({ length: 3 }, () => ({
        teacherId: "b",
        name: "Amit",
        rating: null,
        status: "held",
        isLate: false,
      })),
      { teacherId: "c", name: "Only scheduled", rating: null, status: "scheduled", isLate: false },
    ];
    const board = teacherBoard(rows, 5);
    expect(board.map((t) => t.id)).toEqual(["a", "b"]);
    expect(board[0]).toMatchObject({ held: 9, absent: 1, late: 1, reliabilityPct: 80 });
    expect(board[1]).toMatchObject({ held: 3, reliabilityPct: 100 });
  });
});

describe("small helpers", () => {
  it("makes initials and trends", () => {
    expect(initials("Priya Sharma")).toBe("PS");
    expect(initials("  amit  ")).toBe("A");
    expect(initials("Ram Kumar Verma")).toBe("RV");
    expect(initials(null)).toBe("?");
    expect(trendPct(10, 15)).toBe(50);
    expect(trendPct(10, 5)).toBe(-50);
    expect(trendPct(0, 5)).toBeNull();
  });
});
