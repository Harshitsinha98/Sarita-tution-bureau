import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/log";
import { createRefund, razorpayConfigured } from "@/lib/razorpay";

/**
 * Teacher registration fee (₹199 by default, app_settings.teacher_registration_fee_paise).
 * Paid once at the end of the form; refunded if the admin rejects the application.
 * All writes use the service-role client (browsers can only read their own rows).
 */

export const DEFAULT_FEE_PAISE = 19900;

export async function registrationFeePaise(db: SupabaseClient): Promise<number> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "teacher_registration_fee_paise")
    .maybeSingle();
  const value = Number(data?.value);
  return Number.isInteger(value) && value >= 100 && value <= 10_000_00 ? value : DEFAULT_FEE_PAISE;
}

/**
 * Draft -> applied, plus one review task for the team. Safe to call twice (only a draft moves).
 * `feeWaived`: Razorpay is not connected yet, so the form was submitted without paying.
 */
export async function submitApplication(
  db: SupabaseClient,
  teacherId: string,
  opts: { feeWaived: boolean },
): Promise<boolean> {
  const { data, error } = await db
    .from("teachers")
    .update({ status: "applied", submitted_at: new Date().toISOString() })
    .eq("id", teacherId)
    .eq("status", "draft")
    .select("id");
  if (error) throw new Error(`submit application: ${error.code ?? ""}`);
  if (!data?.length) return false;
  const { error: alertError } = await db.from("alerts").insert({
    type: "teacher_review",
    teacher_id: teacherId,
    severity: "medium",
    due_by: new Date(Date.now() + 24 * 3600_000).toISOString(),
    notes: opts.feeWaived
      ? "New teacher application (registration fee not collected: Razorpay not connected)"
      : "New teacher application, fee paid",
    dedupe_key: `teacher_review:${teacherId}:${new Date().toISOString().slice(0, 10)}`,
  });
  if (alertError && alertError.code !== "23505")
    log.error("teacher_review_alert_failed", { code: alertError.code ?? null });
  return true;
}

/** Marks an order paid (from Checkout or the webhook) and submits the application. Idempotent. */
export async function markFeePaid(
  db: SupabaseClient,
  input: { orderId: string; paymentId: string },
): Promise<"paid" | "already" | "unknown"> {
  const { data, error } = await db
    .from("teacher_fee_payments")
    .update({ status: "paid", razorpay_payment_id: input.paymentId, paid_at: new Date().toISOString() })
    .eq("razorpay_order_id", input.orderId)
    .eq("status", "created")
    .select("teacher_id");
  if (error) throw new Error(`fee paid: ${error.code ?? ""}`);
  const teacherId = data?.[0]?.teacher_id as string | undefined;
  if (!teacherId) {
    const { data: row } = await db
      .from("teacher_fee_payments")
      .select("status")
      .eq("razorpay_order_id", input.orderId)
      .maybeSingle();
    return row ? "already" : "unknown";
  }
  await submitApplication(db, teacherId, { feeWaived: false });
  return "paid";
}

/** Refunds the paid fee of a rejected teacher. Returns what happened, never throws. */
export async function refundTeacherFee(
  db: SupabaseClient,
  teacherId: string,
): Promise<"refunded" | "none" | "failed"> {
  const { data: fee } = await db
    .from("teacher_fee_payments")
    .select("id, amount_paise, razorpay_payment_id")
    .eq("teacher_id", teacherId)
    .in("status", ["paid", "refund_failed"])
    .order("paid_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!fee?.razorpay_payment_id) return "none";
  if (!razorpayConfigured()) return "failed";
  try {
    await db.from("teacher_fee_payments").update({ status: "refund_pending" }).eq("id", fee.id);
    const refund = await createRefund(fee.razorpay_payment_id as string, fee.amount_paise as number, {
      purpose: "teacher_fee_refund",
      teacher_id: teacherId,
    });
    await db
      .from("teacher_fee_payments")
      .update({ status: "refunded", razorpay_refund_id: refund.id, refunded_at: new Date().toISOString() })
      .eq("id", fee.id);
    return "refunded";
  } catch (error) {
    log.error("teacher_fee_refund_failed", {
      message: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    });
    await db.from("teacher_fee_payments").update({ status: "refund_failed" }).eq("id", fee.id);
    return "failed";
  }
}
