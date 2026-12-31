"use server";

import { z } from "zod";
import { check, runFormAction } from "@/lib/actions";
import { writeAudit } from "@/lib/audit";
import { AuthError, requireStaffAction } from "@/lib/auth/guards";
import { log } from "@/lib/log";
import {
  connectWhatsApp,
  disconnectWhatsApp,
  getWhatsAppCreds,
  submitTemplates,
  type SubmitResult,
} from "@/lib/whatsapp/connection";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function failure(name: string, error: unknown): { ok: false; error: string } {
  if (error instanceof AuthError) return { ok: false, error: "Only the admin can do this." };
  const message = error instanceof Error ? error.message.slice(0, 300) : "Something went wrong";
  log.warn("whatsapp_admin_action_failed", { action: name, message: message.slice(0, 120) });
  return { ok: false, error: message };
}

const connectSchema = z.object({
  code: z.string().min(10).max(2000),
  wabaId: z.string().regex(/^\d{5,30}$/),
  phoneNumberId: z
    .string()
    .regex(/^\d{5,30}$/)
    .optional(),
  onboardingType: z.enum(["business_app", "cloud_api"]),
  pin: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});

/** Finishes Meta Embedded Signup (Admin > Settings > WhatsApp > Connect with Facebook). Admin only. */
export async function connectWhatsAppAction(
  input: z.infer<typeof connectSchema>,
): Promise<Result<{ displayPhone: string; verifiedName: string }>> {
  try {
    const { profile } = await requireStaffAction({ adminOnly: true });
    const parsed = connectSchema.safeParse(input);
    if (!parsed.success)
      return { ok: false, error: "Signup did not return the WhatsApp account details. Try again." };
    const r = await connectWhatsApp({ ...parsed.data, actorId: profile.id });
    await writeAudit({
      actorId: profile.id,
      action: "whatsapp_connected",
      entityType: "whatsapp",
      entityId: null,
      details: { waba: parsed.data.wabaId, type: parsed.data.onboardingType },
    });
    return { ok: true, ...r };
  } catch (error) {
    return failure("connect", error);
  }
}

export async function disconnectWhatsAppAction(): Promise<Result> {
  try {
    const { profile } = await requireStaffAction({ adminOnly: true });
    await disconnectWhatsApp();
    await writeAudit({ actorId: profile.id, action: "whatsapp_disconnected", entityType: "whatsapp" });
    return { ok: true };
  } catch (error) {
    return failure("disconnect", error);
  }
}

/** Submits the login-code and notification templates that are not in Meta yet. */
export async function submitTemplatesAction(): Promise<Result<{ results: SubmitResult[] }>> {
  try {
    const { profile } = await requireStaffAction({ adminOnly: true });
    const creds = await getWhatsAppCreds();
    if (!creds) return { ok: false, error: "Connect WhatsApp first." };
    const results = await submitTemplates(creds);
    await writeAudit({
      actorId: profile.id,
      action: "whatsapp_templates_submitted",
      entityType: "whatsapp",
      details: { ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length },
    });
    return { ok: true, results };
  } catch (error) {
    return failure("templates", error);
  }
}

/** Sarita AI answers parents on WhatsApp: on/off. Upsert so it works before the seed migration. */
export async function setWhatsAppAi(formData: FormData): Promise<void> {
  await runFormAction(
    "setWhatsAppAi",
    z.object({ enabled: z.enum(["true", "false"]) }),
    formData,
    async ({ enabled }) => {
      const { supabase, profile } = await requireStaffAction({ adminOnly: true });
      const { error } = await supabase.from("app_settings").upsert(
        {
          key: "whatsapp_ai_enabled",
          value: enabled === "true",
          description:
            "Sarita AI answers parents' WhatsApp questions from their own child's data (classes, homework, fees). Anything it cannot answer becomes an alert for the team.",
          updated_by: profile.id,
        },
        { onConflict: "key" },
      );
      check(error, "whatsapp ai switch");
      await writeAudit({
        actorId: profile.id,
        action: "setting_changed",
        entityType: "app_setting",
        details: { key: "whatsapp_ai_enabled", enabled: enabled === "true" },
      });
    },
  );
}
