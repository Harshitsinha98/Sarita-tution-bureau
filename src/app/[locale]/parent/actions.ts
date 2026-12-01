"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { requireRoleAction } from "@/lib/auth/guards";
import { ensurePaymentLink } from "@/lib/billing";
import { hashPin, verifyPin } from "@/lib/crypto";
import { DISPUTE_REASONS, REPLACEMENT_REASONS } from "@/lib/domain";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function confirmSessionAction(formData: FormData): Promise<void> {
  await runFormAction(
    "confirmSession",
    z.object({ sessionId: z.uuid(), answer: z.enum(["yes", "no"]), reason: z.enum(DISPUTE_REASONS).optional() }),
    formData,
    async ({ sessionId, answer, reason }) => {
      const { supabase } = await requireRoleAction("parent");
      const { error } = await supabase.rpc("confirm_session", { p_session_id: sessionId, p_confirmed: answer === "yes", p_reason: reason ?? null });
      check(error, "confirm session");
    },
  );
}

export async function cancelSessionAction(formData: FormData): Promise<void> {
  await runFormAction("cancelSession", z.object({ sessionId: z.uuid() }), formData, async ({ sessionId }) => {
    const { supabase } = await requireRoleAction("parent");
    const { error } = await supabase.rpc("parent_cancel_session", { p_session_id: sessionId });
    check(error, "cancel session");
  });
}

/** Opens Razorpay for a cycle the parent owns (RLS check first, then the link is created server-side). */
export async function payCycleAction(formData: FormData): Promise<void> {
  const cycleId = z.uuid().safeParse(formData.get("cycleId"));
  if (!cycleId.success) return;
  const { supabase } = await requireRoleAction("parent");
  const { data } = await supabase.from("billing_cycles").select("id").eq("id", cycleId.data).maybeSingle();
  if (!data) return;
  const url = await ensurePaymentLink(cycleId.data);
  if (url) redirect(url);
}

export async function submitFeedbackAction(formData: FormData): Promise<void> {
  await runFormAction(
    "submitFeedback",
    z.object({ assignmentId: z.uuid(), rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() }),
    formData,
    async ({ assignmentId, rating, comment }) => {
      const { supabase } = await requireRoleAction("parent");
      const { error } = await supabase.rpc("parent_submit_feedback", { p_assignment_id: assignmentId, p_rating: rating, p_comment: comment ?? null });
      check(error, "feedback");
    },
  );
}

export async function requestReplacementAction(formData: FormData): Promise<void> {
  await runFormAction(
    "requestReplacement",
    z.object({ assignmentId: z.uuid(), reason: z.enum(REPLACEMENT_REASONS), outcome: z.enum(["new_teacher", "refund"]) }),
    formData,
    async ({ assignmentId, reason, outcome }) => {
      const { supabase } = await requireRoleAction("parent");
      const { error } = await supabase.rpc("parent_request_replacement", { p_assignment_id: assignmentId, p_reason: reason, p_outcome: outcome });
      check(error, "replacement");
    },
  );
}

export async function requestDeletionAction(formData: FormData): Promise<void> {
  await runFormAction("requestDeletion", z.object({ reason: z.string().trim().max(1000).optional() }), formData, async ({ reason }) => {
    const { supabase, profile } = await requireRoleAction("parent");
    const { data: existing } = await supabase.from("data_deletion_requests").select("id").eq("status", "pending").maybeSingle();
    if (existing) return;
    const { error } = await supabase.from("data_deletion_requests").insert({ profile_id: profile.id, reason: reason || null });
    check(error, "deletion request");
  });
}

/** Sets or disables a child's 4-digit student-login PIN. PINs must differ between siblings. */
export async function setStudentPinAction(formData: FormData): Promise<void> {
  await runFormAction(
    "setStudentPin",
    z.object({ studentId: z.uuid(), pin: z.string().regex(/^\d{4}$/).optional(), disable: z.enum(["1"]).optional() }),
    formData,
    async ({ studentId, pin, disable }) => {
      const { supabase } = await requireRoleAction("parent");
      // RLS: a parent can read only their own children.
      const { data: children } = await supabase.from("students").select("id");
      const ids = (children ?? []).map((c) => c.id as string);
      if (!ids.includes(studentId)) throw new Error("not own student");
      const admin = createSupabaseAdminClient();
      if (disable) {
        const { error } = await admin.from("student_pins").update({ enabled: false }).eq("student_id", studentId);
        check(error, "disable pin");
        return;
      }
      if (!pin) return;
      const { data: siblings } = await admin.from("student_pins").select("student_id, pin_hash").in("student_id", ids.filter((id) => id !== studentId)).eq("enabled", true);
      if ((siblings ?? []).some((s) => verifyPin(pin, s.pin_hash as string))) throw new Error("pin_taken");
      const { error } = await admin.from("student_pins").upsert({ student_id: studentId, pin_hash: hashPin(pin), enabled: true }, { onConflict: "student_id" });
      check(error, "set pin");
    },
  );
}
