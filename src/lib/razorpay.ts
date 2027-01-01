import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { MissingConfigError } from "@/lib/env";

/**
 * Minimal Razorpay REST client (no SDK). Test vs live is decided by the keys themselves
 * (rzp_test_… / rzp_live_…); RAZORPAY_MODE must match so a live key is never used by accident.
 */

const API = "https://api.razorpay.com/v1";

export function razorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

function credentials(): { keyId: string; secret: string } {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) throw new MissingConfigError(["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"]);
  const mode = process.env.RAZORPAY_MODE === "live" ? "live" : "test";
  if (!keyId.startsWith(`rzp_${mode}_`)) throw new Error(`RAZORPAY_MODE=${mode} does not match the key type`);
  return { keyId, secret };
}

export function razorpayMode(): "test" | "live" {
  return process.env.RAZORPAY_MODE === "live" ? "live" : "test";
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, fetchImpl: typeof fetch = fetch): Promise<T> {
  const { keyId, secret } = credentials();
  const response = await fetchImpl(`${API}${path}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: { code?: string; description?: string } }) | null;
  if (!response.ok || !data) {
    throw new Error(`razorpay_${response.status}_${data?.error?.code ?? "error"}`);
  }
  return data;
}

export type PaymentLink = { id: string; short_url: string; status: string };

export async function createPaymentLink(input: {
  billingCycleId: string;
  amountPaise: number;
  description: string;
  customerName: string | null;
  customerPhone: string | null;
  callbackUrl: string;
  expireBy?: Date;
  fetchImpl?: typeof fetch;
}): Promise<PaymentLink> {
  return call<PaymentLink>(
    "POST",
    "/payment_links",
    {
      amount: input.amountPaise,
      currency: "INR",
      accept_partial: false,
      description: input.description.slice(0, 2048),
      reference_id: input.billingCycleId.replace(/-/g, "").slice(0, 40),
      customer: {
        ...(input.customerName ? { name: input.customerName.slice(0, 80) } : {}),
        ...(input.customerPhone ? { contact: input.customerPhone } : {}),
      },
      notify: { sms: false, email: false },
      reminder_enable: false,
      notes: { billing_cycle_id: input.billingCycleId },
      callback_url: input.callbackUrl,
      callback_method: "get",
      ...(input.expireBy ? { expire_by: Math.floor(input.expireBy.getTime() / 1000) } : {}),
    },
    input.fetchImpl,
  );
}

export async function createRefund(paymentId: string, amountPaise: number, notes: Record<string, string>, fetchImpl?: typeof fetch) {
  return call<{ id: string; status: string; amount: number }>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise, notes }, fetchImpl);
}

export async function listPayments(from: Date, to: Date, skip = 0, fetchImpl?: typeof fetch) {
  const qs = new URLSearchParams({ from: String(Math.floor(from.getTime() / 1000)), to: String(Math.floor(to.getTime() / 1000)), count: "100", skip: String(skip) });
  return call<{ items: { id: string; amount: number; status: string; notes?: Record<string, string> }[] }>("GET", `/payments?${qs}`, undefined, fetchImpl);
}

/** Public key id for Standard Checkout in the browser (never the secret). */
export function razorpayKeyId(): string | null {
  return razorpayConfigured() ? process.env.RAZORPAY_KEY_ID! : null;
}

export type RazorpayOrder = { id: string; amount: number; currency: string; status: string };

/** Order for Standard Checkout (used for the teacher registration fee). */
export async function createOrder(
  input: { amountPaise: number; receipt: string; notes: Record<string, string> },
  fetchImpl?: typeof fetch,
): Promise<RazorpayOrder> {
  return call<RazorpayOrder>(
    "POST",
    "/orders",
    { amount: input.amountPaise, currency: "INR", receipt: input.receipt.slice(0, 40), notes: input.notes },
    fetchImpl,
  );
}

/**
 * Verifies the signature Checkout returns to the browser: HMAC-SHA256 of "order_id|payment_id"
 * with the key secret (hex). Only then is the payment treated as done without waiting for the webhook.
 */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, secret = process.env.RAZORPAY_KEY_SECRET ?? ""): boolean {
  if (!secret || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex"), "hex");
  const given = Buffer.from(signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Verifies the X-Razorpay-Signature header (HMAC-SHA256 of the raw body, hex). */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"), "hex");
  const given = Buffer.from(signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Extracts what we need from a webhook payload. Returns null for events we do not act on. */
export function parseRazorpayEvent(body: unknown):
  | { kind: "paid"; cycleId: string; paymentId: string; orderId: string | null; amount: number; method: string | null }
  | { kind: "refund"; refundId: string; status: string }
  | { kind: "ignored"; event: string }
  | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { event?: string; payload?: Record<string, { entity?: Record<string, unknown> }> };
  const event = b.event ?? "";
  const payment = b.payload?.payment?.entity as { id?: string; amount?: number; method?: string; order_id?: string; notes?: Record<string, string>; status?: string } | undefined;
  const link = b.payload?.payment_link?.entity as { notes?: Record<string, string> } | undefined;
  if (event === "payment_link.paid" || event === "payment.captured") {
    const cycleId = link?.notes?.billing_cycle_id ?? payment?.notes?.billing_cycle_id;
    if (!cycleId || !payment?.id || typeof payment.amount !== "number") return { kind: "ignored", event };
    if (event === "payment.captured" && payment.status && payment.status !== "captured") return { kind: "ignored", event };
    return { kind: "paid", cycleId, paymentId: payment.id, orderId: payment.order_id ?? null, amount: payment.amount, method: payment.method ?? null };
  }
  if (event === "refund.processed" || event === "refund.failed") {
    const refund = b.payload?.refund?.entity as { id?: string; status?: string } | undefined;
    if (!refund?.id) return { kind: "ignored", event };
    return { kind: "refund", refundId: refund.id, status: event === "refund.processed" ? "processed" : "failed" };
  }
  return { kind: "ignored", event };
}
