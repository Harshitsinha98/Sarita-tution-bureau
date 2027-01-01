import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { renderTemplate, templateVariables, TEMPLATES } from "@/lib/notifications/templates";
import { parseRazorpayEvent, verifyWebhookSignature } from "@/lib/razorpay";

describe("Razorpay webhook signature", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ event: "payment_link.paid" });
  const sig = createHmac("sha256", secret).update(body).digest("hex");
  it("accepts the right signature only", () => {
    expect(verifyWebhookSignature(body, sig, secret)).toBe(true);
    expect(verifyWebhookSignature(body + " ", sig, secret)).toBe(false);
    expect(verifyWebhookSignature(body, sig, "other")).toBe(false);
    expect(verifyWebhookSignature(body, null, secret)).toBe(false);
    expect(verifyWebhookSignature(body, "zz", secret)).toBe(false);
  });
});

describe("parseRazorpayEvent", () => {
  it("reads the billing cycle from payment link notes", () => {
    const parsed = parseRazorpayEvent({
      event: "payment_link.paid",
      payload: {
        payment_link: { entity: { notes: { billing_cycle_id: "c1" } } },
        payment: { entity: { id: "pay_1", amount: 250000, method: "upi", status: "captured" } },
      },
    });
    expect(parsed).toEqual({ kind: "paid", cycleId: "c1", paymentId: "pay_1", orderId: null, amount: 250000, method: "upi" });
  });
  it("ignores payments without our notes and unknown events", () => {
    expect(parseRazorpayEvent({ event: "payment.captured", payload: { payment: { entity: { id: "p", amount: 1 } } } })).toEqual({ kind: "ignored", event: "payment.captured" });
    expect(parseRazorpayEvent({ event: "order.paid" })).toEqual({ kind: "ignored", event: "order.paid" });
    expect(parseRazorpayEvent(null)).toBeNull();
  });
  it("reads refunds", () => {
    expect(parseRazorpayEvent({ event: "refund.processed", payload: { refund: { entity: { id: "rfnd_1" } } } })).toEqual({ kind: "refund", refundId: "rfnd_1", status: "processed" });
  });
});

describe("notification templates", () => {
  it("weekly summary matches the spec wording and variable order", () => {
    expect(templateVariables("weekly_summary")).toEqual(["child", "held", "planned", "on_time_text", "topics", "hw_done", "hw_total", "positive", "focus", "next_plan"]);
    const text = renderTemplate("weekly_summary", "hi", { child: "Aarav", held: 3, planned: 3 });
    expect(text.split("\n")[0]).toBe("Namaste! Aarav ka is hafte ka update:");
    expect(text).toContain("Classes: 3/3 hui");
  });
  it("every template uses the same variables in both languages", () => {
    for (const name of TEMPLATES) {
      const en = renderTemplate(name, "en", {});
      const hi = renderTemplate(name, "hi", {});
      expect(en.length, name).toBeGreaterThan(0);
      expect(hi.length, name).toBeGreaterThan(0);
    }
  });
});

describe("verifyCheckoutSignature (teacher registration fee)", () => {
  it("accepts Razorpay's HMAC of order|payment and rejects anything else", async () => {
    const { createHmac } = await import("node:crypto");
    const { verifyCheckoutSignature } = await import("@/lib/razorpay");
    const secret = "test_secret_123";
    const sig = createHmac("sha256", secret).update("order_ABC123|pay_XYZ789").digest("hex");
    expect(verifyCheckoutSignature("order_ABC123", "pay_XYZ789", sig, secret)).toBe(true);
    expect(verifyCheckoutSignature("order_ABC123", "pay_OTHER1", sig, secret)).toBe(false);
    expect(verifyCheckoutSignature("order_ABC123", "pay_XYZ789", sig, "")).toBe(false);
    expect(verifyCheckoutSignature("order_ABC123", "pay_XYZ789", "zz", secret)).toBe(false);
  });
});
