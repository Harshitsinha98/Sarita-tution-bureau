import { describe, expect, it } from "vitest";
import { computePayout, payoutPeriodKey, perSessionValue, type PayoutSession } from "@/lib/payouts";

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
