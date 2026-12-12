"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { writeAudit } from "@/lib/audit";
import { requireStaffAction } from "@/lib/auth/guards";
import { ensurePaymentLink } from "@/lib/billing";
import { ASSIGNMENT_MODES, REFUND_REASONS } from "@/lib/domain";
import { queueNotification } from "@/lib/notifications/queue";
import { isValidMeetingUrl } from "@/lib/modes";
import { createRefund } from "@/lib/razorpay";

const rupees = z.coerce.number().positive().max(100000).transform((v) => Math.round(v * 100));
/** Empty means "no link"; otherwise an https meeting link (checked again in the database). */
const meetingUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isValidMeetingUrl(v));

export async function enrollStudent(formData: FormData): Promise<void> {
  await runFormAction(
    "enrollStudent",
    z.object({
      requestId: z.uuid(),
      teacherId: z.uuid(),
      demoId: z.uuid().optional(),
      fee: rupees,
      sessions: z.coerce.number().int().min(1).max(62),
      commission: z.coerce.number().min(0).max(100),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      "days[]": z.array(z.enum(["1", "2", "3", "4", "5", "6", "7"])).min(1),
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      minutes: z.coerce.number().int().min(30).max(180),
      mode: z.enum(ASSIGNMENT_MODES).default("home"),
      meetingUrl: meetingUrl,
    }),
    formData,
    async (input) => {
      const { supabase } = await requireStaffAction();
      let baseline: unknown = [];
      if (input.demoId) {
        const { data } = await supabase.from("demos").select("baseline").eq("id", input.demoId).maybeSingle();
        baseline = data?.baseline ?? [];
      }
      const schedule = input["days[]"].map((d) => ({ weekday: Number(d), start: input.startTime, minutes: input.minutes }));
      const { data, error } = await supabase.rpc("staff_create_enrollment", {
        p_request_id: input.requestId,
        p_teacher_id: input.teacherId,
        p_fee_paise: input.fee,
        p_sessions: input.sessions,
        p_commission_pct: input.commission,
        p_schedule: schedule,
        p_start_date: input.startDate,
        p_baseline: baseline,
        p_mode: input.mode,
        p_meeting_url: input.meetingUrl,
      });
      check(error, "enroll");
      const cycleId = (Array.isArray(data) ? data[0] : data)?.billing_cycle_id as string | undefined;
      if (cycleId) {
        await ensurePaymentLink(cycleId);
        await queueNotification({ template: "fee_reminder", relatedId: cycleId, dedupeKey: `fee:${cycleId}:first` });
      }
    },
  );
}

export async function updateAssignmentMode(formData: FormData): Promise<void> {
  await runFormAction(
    "updateAssignmentMode",
    z.object({ assignmentId: z.uuid(), mode: z.enum(ASSIGNMENT_MODES), meetingUrl }),
    formData,
    async ({ assignmentId, mode, meetingUrl: url }) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.rpc("staff_update_assignment_mode", { p_assignment_id: assignmentId, p_mode: mode, p_meeting_url: url });
      check(error, "assignment mode");
    },
  );
}

export async function createLinkAction(formData: FormData): Promise<void> {
  await runFormAction("createLink", z.object({ cycleId: z.uuid() }), formData, async ({ cycleId }) => {
    await requireStaffAction();
    await ensurePaymentLink(cycleId);
  });
}

export async function sendFeeReminder(formData: FormData): Promise<void> {
  await runFormAction("sendFeeReminder", z.object({ cycleId: z.uuid() }), formData, async ({ cycleId }) => {
    await requireStaffAction();
    await ensurePaymentLink(cycleId);
    // One manual reminder per cycle per hour.
    const hour = new Date().toISOString().slice(0, 13);
    await queueNotification({ template: "fee_reminder", relatedId: cycleId, dedupeKey: `fee:${cycleId}:${hour}` });
  });
}

export async function recordManualPayment(formData: FormData): Promise<void> {
  await runFormAction(
    "recordManualPayment",
    z.object({ cycleId: z.uuid(), amount: rupees, method: z.enum(["upi", "cash", "bank"]), reference: z.string().trim().min(3).max(60) }),
    formData,
    async ({ cycleId, amount, method, reference }) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.rpc("record_manual_payment", { p_cycle_id: cycleId, p_amount_paise: amount, p_method: method, p_reference: reference });
      check(error, "manual payment");
      await queueNotification({ template: "payment_receipt", relatedId: cycleId, dedupeKey: `receipt:${cycleId}` });
    },
  );
}

export async function createNextCycle(formData: FormData): Promise<void> {
  await runFormAction("createNextCycle", z.object({ assignmentId: z.uuid() }), formData, async ({ assignmentId }) => {
    const { supabase } = await requireStaffAction();
    const { data, error } = await supabase.rpc("create_next_cycle", { p_assignment_id: assignmentId });
    check(error, "next cycle");
    if (data) await ensurePaymentLink(String(data));
  });
}

export async function addCredit(formData: FormData): Promise<void> {
  await runFormAction(
    "addCredit",
    z.object({ assignmentId: z.uuid(), amount: rupees, reason: z.enum(["goodwill", "adjustment", "teacher_absent"]) }),
    formData,
    async ({ assignmentId, amount, reason }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase.from("credits").insert({ assignment_id: assignmentId, amount_paise: amount, reason, created_by: profile.id });
      check(error, "add credit");
      await writeAudit({ actorId: profile.id, action: "credit_added", entityType: "assignment", entityId: assignmentId, details: { amount_paise: amount, reason } });
    },
  );
}

/** Admin-only refund. Razorpay payments are refunded through the API; manual ones are recorded. */
export async function issueRefund(formData: FormData): Promise<void> {
  await runFormAction(
    "issueRefund",
    z.object({ paymentId: z.uuid(), amount: rupees, reason: z.enum(REFUND_REASONS), notes: z.string().trim().max(500).optional() }),
    formData,
    async ({ paymentId, amount, reason, notes }) => {
      const { supabase, profile } = await requireStaffAction({ adminOnly: true });
      const { data: payment } = await supabase
        .from("payments")
        .select("id, razorpay_payment_id, amount_paise, billing_cycle_id, refunds(amount_paise, status)")
        .eq("id", paymentId)
        .single();
      if (!payment) throw new Error("payment not found");
      const refunded = ((payment.refunds ?? []) as { amount_paise: number; status: string }[])
        .filter((r) => r.status !== "failed")
        .reduce((sum, r) => sum + r.amount_paise, 0);
      if (amount > payment.amount_paise - refunded) throw new Error("refund exceeds payment");

      const isRazorpay = String(payment.razorpay_payment_id).startsWith("pay_");
      let razorpayRefundId: string | null = null;
      if (isRazorpay) {
        const refund = await createRefund(payment.razorpay_payment_id as string, amount, { reason });
        razorpayRefundId = refund.id;
      }
      const { error } = await supabase.from("refunds").insert({
        payment_id: payment.id,
        amount_paise: amount,
        reason_code: reason,
        notes: notes || null,
        requested_by: profile.id,
        razorpay_refund_id: razorpayRefundId,
        status: isRazorpay ? "pending" : "processed",
        processed_at: isRazorpay ? null : new Date().toISOString(),
      });
      check(error, "refund row");
      const full = refunded + amount >= payment.amount_paise;
      await supabase.from("billing_cycles").update({ status: full ? "refunded" : "partially_refunded" }).eq("id", payment.billing_cycle_id);
      await writeAudit({ actorId: profile.id, action: "refund_issued", entityType: "payment", entityId: payment.id, details: { amount_paise: amount, reason } });
    },
  );
}
