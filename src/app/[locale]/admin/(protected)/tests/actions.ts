"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { writeAudit } from "@/lib/audit";
import { requireStaffAction } from "@/lib/auth/guards";
import { getPublicCatalog } from "@/lib/settings";
import { istDate } from "@/lib/time";
import { loadGuaranteeInput } from "./data";
import { resultGuarantee } from "@/lib/metrics";

/** Staff record a Sarita neutral test (taken by ops at home or online, not by the teacher). */
export async function addNeutralTestAction(formData: FormData): Promise<void> {
  await runFormAction(
    "addNeutralTest",
    z
      .object({
        assignmentId: z.uuid(),
        type: z.enum(["baseline", "monthly"]),
        subject: z.string().trim().min(1).max(40),
        score: z.coerce.number().min(0).max(1000),
        max: z.coerce.number().positive().max(1000),
        takenOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        notes: z.string().trim().max(500).optional(),
      })
      .refine((v) => v.score <= v.max, "score above max"),
    formData,
    async (input) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.rpc("staff_add_neutral_test", {
        p_assignment_id: input.assignmentId,
        p_type: input.type,
        p_subject: input.subject,
        p_score: input.score,
        p_max: input.max,
        p_taken_on: input.takenOn,
        p_notes: input.notes ?? null,
      });
      check(error, "neutral test");
    },
  );
}

/**
 * Admin applies the result-guarantee credit. The status is recomputed on the server from the
 * database (never trusted from the form), and the credit is created once per assignment.
 */
export async function applyResultGuaranteeAction(formData: FormData): Promise<void> {
  await runFormAction("applyResultGuarantee", z.object({ assignmentId: z.uuid() }), formData, async ({ assignmentId }) => {
    const { supabase, profile } = await requireStaffAction({ adminOnly: true });
    const catalog = await getPublicCatalog();
    const input = await loadGuaranteeInput(supabase, assignmentId);
    if (!input) return;
    const status = resultGuarantee({
      ...input,
      today: istDate(),
      months: catalog.resultGuaranteeMonths,
      minPts: catalog.resultGuaranteeMinPts,
    });
    if (status.state !== "not_met" || status.creditPaise <= 0) return;
    const { error } = await supabase.from("credits").insert({
      assignment_id: assignmentId,
      amount_paise: status.creditPaise,
      reason: "result_guarantee",
      dedupe_key: `result_guarantee:${assignmentId}`,
      created_by: profile.id,
    });
    if (error?.code === "23505") return; // already credited
    check(error, "guarantee credit");
    await writeAudit({
      actorId: profile.id,
      action: "result_guarantee_credit",
      entityType: "assignment",
      entityId: assignmentId,
      details: { amount_paise: status.creditPaise, improvement_pts: status.improvementPts },
    });
  });
}
