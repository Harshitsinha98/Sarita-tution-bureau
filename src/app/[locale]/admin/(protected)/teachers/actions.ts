"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { writeAudit } from "@/lib/audit";
import { requireStaffAction } from "@/lib/auth/guards";
import { TEACHER_STATUSES } from "@/lib/domain";
import { log } from "@/lib/log";
import { queueNotification } from "@/lib/notifications/queue";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { refundTeacherFee } from "@/lib/teacher-fee";

const DOC_LABELS: Record<string, string> = {
  aadhaar_front: "Aadhaar (front)",
  aadhaar_back: "Aadhaar (back)",
  liveness_video: "Live video",
  photo: "Profile photo",
  marksheet_10: "10th marksheet",
  marksheet_12: "12th marksheet",
  graduation: "Graduation marksheet",
  postgrad: "Post-graduation marksheet",
  certificate: "Certificate",
  resume: "Resume",
};

/** Admin approves or rejects one onboarding document. A rejection tells the teacher on WhatsApp. */
export async function reviewDocument(formData: FormData): Promise<void> {
  await runFormAction(
    "reviewDocument",
    z
      .object({ documentId: z.uuid(), decision: z.enum(["approve", "reject"]), note: z.string().trim().max(300).optional() })
      .refine((v) => v.decision === "approve" || (v.note ?? "").length > 0, "note required"),
    formData,
    async ({ documentId, decision, note }) => {
      const { supabase, profile } = await requireStaffAction();
      const approve = decision === "approve";
      const { data, error } = await supabase
        .from("teacher_documents")
        .update({
          review_status: approve ? "approved" : "rejected",
          review_note: approve ? null : note,
          verified_by: approve ? profile.id : null,
          verified_at: approve ? new Date().toISOString() : null,
        })
        .eq("id", documentId)
        .select("teacher_id, type")
        .single();
      check(error, "review document");
      await writeAudit({ actorId: profile.id, action: approve ? "document_approved" : "document_rejected", entityType: "teacher_document", entityId: documentId });
      if (!approve && data) {
        await queueNotification({
          template: "teacher_docs_rejected",
          relatedId: data.teacher_id as string,
          dedupeKey: `teacher_doc_rejected:${documentId}`,
          vars: { docs: DOC_LABELS[data.type as string] ?? String(data.type), note: note ?? "" },
        });
      }
    },
  );
}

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
      const db = createSupabaseAdminClient();
      if (status === "approved") {
        // The live video is kept 30 days after approval, then deleted by the daily job.
        await db
          .from("teacher_documents")
          .update({ delete_after: new Date(Date.now() + 30 * 86_400_000).toISOString() })
          .eq("teacher_id", teacherId)
          .eq("type", "liveness_video")
          .is("deleted_at", null);
        await queueNotification({ template: "teacher_approved", relatedId: teacherId, dedupeKey: `teacher_approved:${teacherId}` });
      }
      if (status === "rejected") {
        const refund = await refundTeacherFee(db, teacherId);
        if (refund !== "none") {
          log.info("teacher_fee_refund", { result: refund });
          await writeAudit({ actorId: profile.id, action: `teacher_fee_${refund}`, entityType: "teacher", entityId: teacherId });
        }
      }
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

/** Retry a failed registration-fee refund. */
export async function retryTeacherRefund(formData: FormData): Promise<void> {
  await runFormAction("retryTeacherRefund", z.object({ teacherId: z.uuid() }), formData, async ({ teacherId }) => {
    const { profile } = await requireStaffAction({ adminOnly: true });
    const result = await refundTeacherFee(createSupabaseAdminClient(), teacherId);
    await writeAudit({ actorId: profile.id, action: `teacher_fee_${result}`, entityType: "teacher", entityId: teacherId });
  });
}
