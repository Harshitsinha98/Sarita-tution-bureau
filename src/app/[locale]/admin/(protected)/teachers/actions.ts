"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { writeAudit } from "@/lib/audit";
import { requireStaffAction } from "@/lib/auth/guards";
import { TEACHER_STATUSES } from "@/lib/domain";

export async function verifyDocument(formData: FormData): Promise<void> {
  await runFormAction("verifyDocument", z.object({ documentId: z.uuid() }), formData, async ({ documentId }) => {
    const { supabase, profile } = await requireStaffAction();
    const { error } = await supabase
      .from("teacher_documents")
      .update({ verified_by: profile.id, verified_at: new Date().toISOString() })
      .eq("id", documentId);
    check(error, "verify document");
    await writeAudit({ actorId: profile.id, action: "document_verified", entityType: "teacher_document", entityId: documentId });
  });
}

export async function markReferenceCalled(formData: FormData): Promise<void> {
  await runFormAction(
    "markReferenceCalled",
    z.object({ referenceId: z.uuid(), notes: z.string().trim().max(1000).optional() }),
    formData,
    async ({ referenceId, notes }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("teacher_references")
        .update({ called_by: profile.id, called_at: new Date().toISOString(), notes: notes || null })
        .eq("id", referenceId);
      check(error, "reference called");
    },
  );
}

const flag = z.enum(["on"]).optional().transform((v) => v === "on");

export async function saveChecklist(formData: FormData): Promise<void> {
  await runFormAction(
    "saveChecklist",
    z.object({
      teacherId: z.uuid(),
      idChecked: flag,
      referencesCalled: flag,
      interviewDone: flag,
      policeVerified: flag,
      notes: z.string().trim().max(2000).optional(),
    }),
    formData,
    async ({ teacherId, idChecked, referencesCalled, interviewDone, policeVerified, notes }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("teachers")
        .update({
          verification_checklist: {
            id_checked: idChecked,
            references_called: referencesCalled,
            interview_done: interviewDone,
            notes: notes ?? "",
            updated_by: profile.id,
            updated_at: new Date().toISOString(),
          },
          police_verified: policeVerified,
        })
        .eq("id", teacherId);
      check(error, "save checklist");
    },
  );
}

export async function setTeacherStatus(formData: FormData): Promise<void> {
  await runFormAction(
    "setTeacherStatus",
    z
      .object({ teacherId: z.uuid(), status: z.enum(TEACHER_STATUSES), reason: z.string().trim().max(500).optional() })
      .refine((v) => !["rejected", "blocked"].includes(v.status) || (v.reason ?? "").length > 0, "reason required"),
    formData,
    async ({ teacherId, status, reason }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("teachers")
        .update({
          status,
          status_reason: reason || null,
          ...(status === "approved" ? { approved_at: new Date().toISOString() } : {}),
        })
        .eq("id", teacherId);
      check(error, "teacher status");
      await writeAudit({ actorId: profile.id, action: `teacher_status_${status}`, entityType: "teacher", entityId: teacherId });
    },
  );
}

/** Home / online teaching and the backup-online pool ("class kabhi miss nahi hogi"). */
export async function saveTeachingModes(formData: FormData): Promise<void> {
  await runFormAction(
    "saveTeachingModes",
    z
      .object({ teacherId: z.uuid(), teachesHome: flag, teachesOnline: flag, backupOnline: flag })
      .refine((v) => v.teachesHome || v.teachesOnline, "teaches nothing"),
    formData,
    async ({ teacherId, teachesHome, teachesOnline, backupOnline }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("teachers")
        .update({ teaches_home: teachesHome, teaches_online: teachesOnline, backup_online: teachesOnline && backupOnline })
        .eq("id", teacherId);
      check(error, "teaching modes");
      await writeAudit({ actorId: profile.id, action: "teacher_modes_changed", entityType: "teacher", entityId: teacherId });
    },
  );
}
