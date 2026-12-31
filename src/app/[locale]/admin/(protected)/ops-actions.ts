"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { writeAudit } from "@/lib/audit";
import { requireStaffAction } from "@/lib/auth/guards";
import { generateSessionsJob, monthlyReportsJob, payoutCalcJob } from "@/lib/jobs";
import { queueNotification } from "@/lib/notifications/queue";
import { isValidMeetingUrl } from "@/lib/modes";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const meetingUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isValidMeetingUrl(v));

export async function generateSessionsAction(formData: FormData): Promise<void> {
  await runFormAction("generateSessions", z.object({}), formData, async () => {
    await requireStaffAction();
    await generateSessionsJob();
  });
}

export async function resolveSessionAction(formData: FormData): Promise<void> {
  await runFormAction(
    "resolveSession",
    z.object({ sessionId: z.uuid(), status: z.enum(["held", "teacher_absent", "student_absent", "rescheduled", "cancelled"]), note: z.string().max(500).optional() }),
    formData,
    async ({ sessionId, status, note }) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.rpc("staff_resolve_session", { p_session_id: sessionId, p_status: status, p_note: note ?? null });
      check(error, "resolve session");
    },
  );
}

/** Hands one class to a backup online teacher (or removes the backup with teacherId = "none"). */
export async function assignSubstituteAction(formData: FormData): Promise<void> {
  await runFormAction(
    "assignSubstitute",
    z.object({ sessionId: z.uuid(), teacherId: z.union([z.uuid(), z.literal("none")]), meetingUrl }),
    formData,
    async ({ sessionId, teacherId, meetingUrl: url }) => {
      const { supabase } = await requireStaffAction();
      const substitute = teacherId === "none" ? null : teacherId;
      const { error } = await supabase.rpc("staff_assign_substitute", { p_session_id: sessionId, p_teacher_id: substitute, p_meeting_url: url });
      check(error, "assign substitute");
      if (substitute) {
        await queueNotification({ template: "backup_teacher_assigned", relatedId: sessionId, dedupeKey: `backup:${sessionId}:${substitute}` });
        await queueNotification({ template: "backup_class_teacher", relatedId: sessionId, dedupeKey: `backup_t:${sessionId}:${substitute}` });
      }
    },
  );
}

/** Moves one class between home and online (hybrid days: rain, flood, fog, festival crowds). */
export async function setSessionModeAction(formData: FormData): Promise<void> {
  await runFormAction(
    "setSessionMode",
    z.object({ sessionId: z.uuid(), mode: z.enum(["home", "online"]), meetingUrl }),
    formData,
    async ({ sessionId, mode, meetingUrl: url }) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.rpc("staff_set_session_mode", { p_session_id: sessionId, p_mode: mode, p_meeting_url: url });
      check(error, "session mode");
      if (mode === "online") {
        await queueNotification({ template: "class_moved_online", relatedId: sessionId, dedupeKey: `online:${sessionId}` });
      }
    },
  );
}

export async function setAssignmentStatus(formData: FormData): Promise<void> {
  await runFormAction(
    "setAssignmentStatus",
    z.object({ assignmentId: z.uuid(), status: z.enum(["active", "paused", "ended"]), reason: z.string().trim().max(300).optional() }),
    formData,
    async ({ assignmentId, status, reason }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("assignments")
        .update({ status, ...(status === "ended" ? { ended_at: new Date().toISOString(), end_reason: reason || null } : {}) })
        .eq("id", assignmentId);
      check(error, "assignment status");
      if (status === "ended") {
        // Future classes of an ended assignment are cancelled.
        await supabase.from("sessions").update({ status: "cancelled" }).eq("assignment_id", assignmentId).eq("status", "scheduled").gt("scheduled_start", new Date().toISOString());
      }
      await writeAudit({ actorId: profile.id, action: `assignment_${status}`, entityType: "assignment", entityId: assignmentId });
    },
  );
}

export async function updateAlert(formData: FormData): Promise<void> {
  await runFormAction(
    "updateAlert",
    z.object({ alertId: z.uuid(), status: z.enum(["acknowledged", "resolved"]), notes: z.string().trim().max(1000).optional() }),
    formData,
    async ({ alertId, status, notes }) => {
      const { supabase, profile } = await requireStaffAction();
      const { error } = await supabase
        .from("alerts")
        .update({ status, ...(notes ? { notes } : {}), ...(status === "resolved" ? { resolved_by: profile.id, resolved_at: new Date().toISOString() } : {}) })
        .eq("id", alertId);
      check(error, "alert");
      // Answering a feedback alert also closes its 48-hour timer.
      const { data: alert } = await supabase.from("alerts").select("type, assignment_id").eq("id", alertId).single();
      if (status === "resolved" && alert && (alert.type === "feedback_response" || alert.type === "low_rating")) {
        await supabase.from("feedback").update({ responded_at: new Date().toISOString(), responded_by: profile.id, response_text: notes || null }).eq("assignment_id", alert.assignment_id).is("responded_at", null);
      }
    },
  );
}

export async function resolveReplacement(formData: FormData): Promise<void> {
  await runFormAction("resolveReplacement", z.object({ replacementId: z.uuid(), notes: z.string().max(1000).optional() }), formData, async ({ replacementId, notes }) => {
    const { supabase, profile } = await requireStaffAction();
    const { error } = await supabase.from("replacements").update({ status: "resolved", handled_by: profile.id, notes: notes || null }).eq("id", replacementId);
    check(error, "replacement");
  });
}

export async function resolveDeletion(formData: FormData): Promise<void> {
  await runFormAction("resolveDeletion", z.object({ requestId: z.uuid(), status: z.enum(["completed", "rejected", "in_progress"]), notes: z.string().max(1000).optional() }), formData, async ({ requestId, status, notes }) => {
    const { supabase, profile } = await requireStaffAction({ adminOnly: true });
    const { error } = await supabase.from("data_deletion_requests").update({ status, notes: notes || null, handled_by: profile.id, handled_at: new Date().toISOString() }).eq("id", requestId);
    check(error, "deletion");
    await writeAudit({ actorId: profile.id, action: `data_deletion_${status}`, entityType: "data_deletion_request", entityId: requestId });
  });
}

export async function calculatePayoutsAction(formData: FormData): Promise<void> {
  await runFormAction("calculatePayouts", z.object({}), formData, async () => {
    await requireStaffAction();
    await payoutCalcJob();
  });
}

export async function markPayoutPaid(formData: FormData): Promise<void> {
  await runFormAction("markPayoutPaid", z.object({ payoutId: z.uuid(), utr: z.string().trim().regex(/^[A-Za-z0-9-]{6,40}$/) }), formData, async ({ payoutId, utr }) => {
    const { supabase } = await requireStaffAction();
    const { error } = await supabase.rpc("mark_payout_paid", { p_payout_id: payoutId, p_utr: utr });
    check(error, "payout paid");
    await queueNotification({ template: "payout_done", relatedId: payoutId, dedupeKey: `payout:${payoutId}` });
  });
}

export async function generateReportsAction(formData: FormData): Promise<void> {
  await runFormAction("generateReports", z.object({ period: z.string().regex(/^\d{4}-\d{2}-01$/).optional() }), formData, async ({ period }) => {
    await requireStaffAction();
    await monthlyReportsJob(period, { send: false });
  });
}

export async function saveReport(formData: FormData): Promise<void> {
  await runFormAction(
    "saveReport",
    z.object({ reportId: z.uuid(), teacherRemark: z.string().trim().max(1000).optional(), parentAction: z.string().trim().max(1000).optional(), nextPlan: z.string().trim().max(1000).optional() }),
    formData,
    async ({ reportId, teacherRemark, parentAction, nextPlan }) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.from("monthly_reports").update({ teacher_remark: teacherRemark || null, parent_action: parentAction || null, next_plan: nextPlan || null }).eq("id", reportId);
      check(error, "save report");
    },
  );
}

export async function sendReport(formData: FormData): Promise<void> {
  await runFormAction("sendReport", z.object({ reportId: z.uuid() }), formData, async ({ reportId }) => {
    const { supabase } = await requireStaffAction();
    const { error } = await supabase.from("monthly_reports").update({ sent_at: new Date().toISOString() }).eq("id", reportId);
    check(error, "send report");
    await queueNotification({ template: "monthly_report", relatedId: reportId, dedupeKey: `report:${reportId}:${Date.now()}` });
  });
}

// ---- Settings (admin only; RLS enforces the same) ----

export async function saveSetting(formData: FormData): Promise<void> {
  await runFormAction("saveSetting", z.object({ key: z.string().regex(/^[a-z0-9_]+$/), value: z.string().max(5000) }), formData, async ({ key, value }) => {
    const { supabase, profile } = await requireStaffAction({ adminOnly: true });
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = value;
    }
    const { error } = await supabase.from("app_settings").update({ value: parsed, updated_by: profile.id }).eq("key", key);
    check(error, "save setting");
    await writeAudit({ actorId: profile.id, action: "setting_changed", entityType: "app_setting", details: { key } });
  });
}

/** Admin > Settings > System status: WhatsApp-first login codes on/off. Upsert so it works before the seed migration. */
export async function setWhatsAppOtp(formData: FormData): Promise<void> {
  await runFormAction("setWhatsAppOtp", z.object({ enabled: z.enum(["true", "false"]) }), formData, async ({ enabled }) => {
    const { supabase, profile } = await requireStaffAction({ adminOnly: true });
    const { error } = await supabase.from("app_settings").upsert(
      {
        key: "whatsapp_otp_enabled",
        value: enabled === "true",
        description: "Send login OTPs on WhatsApp first (needs the WhatsApp OTP template and keys on the server). SMS stays as the fallback.",
        updated_by: profile.id,
      },
      { onConflict: "key" },
    );
    check(error, "whatsapp otp switch");
    await writeAudit({ actorId: profile.id, action: "setting_changed", entityType: "app_setting", details: { key: "whatsapp_otp_enabled", enabled: enabled === "true" } });
  });
}

export async function saveAdSpend(formData: FormData): Promise<void> {
  await runFormAction("saveAdSpend", z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), rupees: z.coerce.number().min(0).max(10000000) }), formData, async ({ month, rupees }) => {
    const { supabase, profile } = await requireStaffAction({ adminOnly: true });
    const { data } = await supabase.from("app_settings").select("value").eq("key", "ad_spend").single();
    const value = { ...((data?.value as Record<string, number>) ?? {}), [month]: Math.round(rupees * 100) };
    const { error } = await supabase.from("app_settings").update({ value, updated_by: profile.id }).eq("key", "ad_spend");
    check(error, "ad spend");
  });
}

export async function addLocality(formData: FormData): Promise<void> {
  await runFormAction(
    "addLocality",
    z.object({ nameHi: z.string().trim().min(1).max(80), nameEn: z.string().trim().min(1).max(80), pincode: z.string().regex(/^[1-9]\d{5}$/).optional().or(z.literal("")) }),
    formData,
    async ({ nameHi, nameEn, pincode }) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.from("localities").insert({ name_hi: nameHi, name_en: nameEn, pincode: pincode || null, sort_order: 500 });
      check(error, "add locality");
    },
  );
}

export async function toggleLocality(formData: FormData): Promise<void> {
  await runFormAction("toggleLocality", z.object({ id: z.uuid(), active: z.enum(["true", "false"]) }), formData, async ({ id, active }) => {
    const { supabase } = await requireStaffAction();
    const { error } = await supabase.from("localities").update({ is_active: active === "true" }).eq("id", id);
    check(error, "toggle locality");
  });
}

export async function addTopic(formData: FormData): Promise<void> {
  await runFormAction(
    "addTopic",
    z.object({ subject: z.string().min(1).max(40), classCode: z.string().min(1).max(20), nameHi: z.string().trim().min(1).max(120), nameEn: z.string().trim().min(1).max(120) }),
    formData,
    async ({ subject, classCode, nameHi, nameEn }) => {
      const { supabase } = await requireStaffAction();
      const { error } = await supabase.from("topics_catalog").insert({ subject, class: classCode, name_hi: nameHi, name_en: nameEn });
      check(error, "add topic");
    },
  );
}

/** Gives an existing account the admin or ops role (user must already exist in Supabase Auth). */
export async function setStaffRole(formData: FormData): Promise<void> {
  await runFormAction("setStaffRole", z.object({ email: z.email(), role: z.enum(["admin", "ops"]) }), formData, async ({ email, role }) => {
    const { profile } = await requireStaffAction({ adminOnly: true });
    const admin = createSupabaseAdminClient();
    const { data: target } = await admin.from("profiles").select("id").ilike("email", email).maybeSingle();
    if (!target) throw new Error("user not found");
    await admin.auth.admin.updateUserById(target.id as string, { app_metadata: { role } });
    const { error } = await admin.from("profiles").update({ role, is_active: true }).eq("id", target.id);
    check(error, "staff role");
    await writeAudit({ actorId: profile.id, action: `role_set_${role}`, entityType: "profile", entityId: target.id as string });
  });
}
