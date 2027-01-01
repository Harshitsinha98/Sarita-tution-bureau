import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { log } from "@/lib/log";
import { queueNotification } from "@/lib/notifications/queue";
import { parseRazorpayEvent, verifyWebhookSignature } from "@/lib/razorpay";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { markFeePaid } from "@/lib/teacher-fee";

/** payment.captured for a teacher registration fee order (notes.purpose = teacher_fee). */
function teacherFeePayment(body: unknown): { orderId: string; paymentId: string } | null {
  const b = body as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; status?: string; notes?: Record<string, string> } } } };
  const p = b?.payload?.payment?.entity;
  if (b?.event !== "payment.captured" || p?.notes?.purpose !== "teacher_fee" || !p.id || !p.order_id) return null;
  return { orderId: p.order_id, paymentId: p.id };
}

/**
 * Razorpay webhook. Configure in Razorpay Dashboard > Webhooks with URL
 * https://<domain>/api/webhooks/razorpay and events payment_link.paid, payment.captured,
 * payment.failed, refund.processed, refund.failed. Signature-verified and idempotent per event id.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    log.error("razorpay_webhook_not_configured");
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get("x-razorpay-signature"), secret)) {
    log.warn("razorpay_webhook_bad_signature");
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  // Razorpay sends x-razorpay-event-id; fall back to a hash of the body so replays still dedupe.
  const eventId = request.headers.get("x-razorpay-event-id") ?? createHash("sha256").update(raw).digest("hex");
  const parsed = parseRazorpayEvent(body);
  const db = createSupabaseAdminClient();

  try {
    const teacherFee = teacherFeePayment(body);
    if (teacherFee) {
      const { error: seen } = await db
        .from("webhook_events")
        .insert({ provider: "razorpay", event_id: eventId, event_type: "teacher_fee", payload: body, processed_at: new Date().toISOString() });
      if (!seen) {
        const result = await markFeePaid(db, teacherFee);
        log.info("razorpay_teacher_fee", { result });
      }
      return NextResponse.json({ ok: true });
    }
    if (parsed?.kind === "paid") {
      const { data, error } = await db.rpc("record_razorpay_payment", {
        p_event_id: eventId,
        p_event_type: (body as { event: string }).event,
        p_cycle_id: parsed.cycleId,
        p_payment_id: parsed.paymentId,
        p_order_id: parsed.orderId,
        p_amount_paise: parsed.amount,
        p_method: parsed.method,
        p_payload: body,
      });
      if (error) throw new Error(`record payment: ${error.code ?? ""}`);
      log.info("razorpay_payment", { result: String(data), cycleId: parsed.cycleId });
      if (data === "processed") {
        await queueNotification({ template: "payment_receipt", relatedId: parsed.cycleId, dedupeKey: `receipt:${parsed.cycleId}` });
      }
    } else if (parsed?.kind === "refund") {
      const { error: insertError } = await db
        .from("webhook_events")
        .insert({ provider: "razorpay", event_id: eventId, event_type: "refund", payload: body, processed_at: new Date().toISOString() });
      if (!insertError) {
        await db
          .from("refunds")
          .update({ status: parsed.status, processed_at: parsed.status === "processed" ? new Date().toISOString() : null })
          .eq("razorpay_refund_id", parsed.refundId);
        if (parsed.status === "processed") {
          await db.from("teacher_fee_payments").update({ status: "refunded", refunded_at: new Date().toISOString() }).eq("razorpay_refund_id", parsed.refundId);
        }
      }
    } else {
      // Store other events (e.g. payment.failed) for the record; ignore duplicates.
      await db
        .from("webhook_events")
        .insert({ provider: "razorpay", event_id: eventId, event_type: parsed?.kind === "ignored" ? parsed.event : "unknown", payload: body, processed_at: new Date().toISOString() });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    log.error("razorpay_webhook_failed", { message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    // 500 makes Razorpay retry later; the event id keeps the retry idempotent.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
