import { describe, expect, it } from "vitest";
import { computePayout, payoutPeriodKey, payoutTeacherId, perSessionValue, type PayoutSession } from "@/lib/payouts";

const s = (sessionId: string, o: Partial<PayoutSession> = {}): PayoutSession => ({
  sessionId,
  assignmentId: "a1",
  cycleAmountPaise: 300000,
  sessionsPlanned: 12,
  commissionPct: 15,
  ...o,
});

describe("payout maths (hand-calculated)", () => {
  it("₹3,000 for 12 classes, 10 confirmed, 15% commission", () => {
    // per class ₹250 → gross ₹2,500 → commission ₹375 → net ₹2,125
    const ten = Array.from({ length: 10 }, (_, i) => s(`s${i}`));
    expect(computePayout(ten)).toMatchObject({ sessions: 10, gross: 250000, commission: 37500, net: 212500 });
  });

  it("uneven per-class value is floored (₹2,500 / 12 = ₹208.33 → ₹208.33 floor in paise)", () => {
    expect(perSessionValue(250000, 12)).toBe(20833);
    const r = computePayout([s("x", { cycleAmountPaise: 250000 }), s("y", { cycleAmountPaise: 250000 })]);
    expect(r).toMatchObject({ gross: 41666, commission: 6250, net: 35416 });
  });

  it("partial cycle across two assignments with different commission", () => {
    const r = computePayout([
      s("a", { assignmentId: "a1" }),
      s("b", { assignmentId: "a1" }),
      s("c", { assignmentId: "a2", cycleAmountPaise: 200000, sessionsPlanned: 8, commissionPct: 20 }),
    ]);
    // a1: 2 × 25000 = 50000, commission 7500, net 42500
    // a2: 1 × 25000 = 25000, commission 5000, net 20000
    expect(r).toMatchObject({ sessions: 3, gross: 75000, commission: 12500, net: 62500 });
    expect(r.byAssignment).toHaveLength(2);
  });

  it("never pays the same session twice", () => {
    expect(computePayout([s("same"), s("same")]).sessions).toBe(1);
  });

  it("rejects float amounts", () => {
    expect(() => perSessionValue(100.5, 2)).toThrow();
    expect(() => perSessionValue(100, 0)).toThrow();
  });
});

describe("payoutPeriodKey", () => {
  it("monthly and ISO-week keys", () => {
    expect(payoutPeriodKey("2026-12-01", false)).toBe("2026-12");
    expect(payoutPeriodKey("2026-12-01", true)).toBe("2026-W49");
    expect(payoutPeriodKey("2027-01-01", true)).toBe("2026-W53");
  });
});

describe("backup teacher payouts", () => {
  it("pays the substitute, never the assigned teacher, for a class the substitute took", () => {
    expect(payoutTeacherId({ substituteTeacherId: null, assignedTeacherId: "main" })).toBe("main");
    expect(payoutTeacherId({ substituteTeacherId: "backup", assignedTeacherId: "main" })).toBe("backup");
  });

  it("splits one month correctly: 11 classes by the teacher, 1 by the backup (₹2,400 fee, 12 classes, 15%)", () => {
    const sessions = Array.from({ length: 12 }, (_, i) => ({
      sessionId: `s${i}`,
      assignmentId: "a1",
      cycleAmountPaise: 240000,
      sessionsPlanned: 12,
      commissionPct: 15,
      teacher: payoutTeacherId({ substituteTeacherId: i === 5 ? "backup" : null, assignedTeacherId: "main" }),
    }));
    const main = computePayout(sessions.filter((s) => s.teacher === "main"));
    const backup = computePayout(sessions.filter((s) => s.teacher === "backup"));
    // Per class ₹200. Teacher: 11 × 200 = 2,200 gross, 330 commission, 1,870 net. Backup: 200, 30, 170.
    expect([main.gross, main.commission, main.net]).toEqual([220000, 33000, 187000]);
    expect([backup.gross, backup.commission, backup.net]).toEqual([20000, 3000, 17000]);
    expect(main.gross + backup.gross).toBe(240000);
  });
});
