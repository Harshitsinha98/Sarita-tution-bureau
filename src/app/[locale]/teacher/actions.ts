"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { requireRoleAction } from "@/lib/auth/guards";

export async function respondToOffer(formData: FormData): Promise<void> {
  await runFormAction(
    "respondToOffer",
    z.object({ offerId: z.uuid(), accept: z.enum(["yes", "no"]), reason: z.string().trim().max(300).optional() }),
    formData,
    async ({ offerId, accept, reason }) => {
      const { supabase } = await requireRoleAction("teacher");
      const { error } = await supabase.rpc("respond_to_offer", { p_offer_id: offerId, p_accept: accept === "yes", p_reason: reason ?? null });
      check(error, "respond to offer");
    },
  );
}

export async function addAssessment(formData: FormData): Promise<void> {
  await runFormAction(
    "addAssessment",
    z.object({
      assignmentId: z.uuid(),
      type: z.enum(["monthly", "adhoc"]),
      subject: z.string().min(1).max(40),
      score: z.coerce.number().min(0).max(1000),
      max: z.coerce.number().positive().max(1000),
      takenOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().max(500).optional(),
    }),
    formData,
    async (input) => {
      const { supabase } = await requireRoleAction("teacher");
      const { error } = await supabase.rpc("teacher_add_assessment", {
        p_assignment_id: input.assignmentId,
        p_type: input.type,
        p_subject: input.subject,
        p_score: input.score,
        p_max: input.max,
        p_taken_on: input.takenOn,
        p_notes: input.notes ?? null,
      });
      check(error, "add assessment");
    },
  );
}
