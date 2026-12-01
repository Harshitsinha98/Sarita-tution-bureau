"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { DISPUTE_REASONS } from "@/lib/domain";
import { parseConfirmToken } from "@/lib/links";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** The signed token proves which session this is; the database function applies the rules. */
export async function confirmByToken(formData: FormData): Promise<void> {
  const parsed = z
    .object({ token: z.string().min(40).max(200), answer: z.enum(["yes", "no"]), reason: z.enum(DISPUTE_REASONS).optional() })
    .safeParse({ token: formData.get("token"), answer: formData.get("answer"), reason: formData.get("reason") ?? undefined });
  if (!parsed.success) return;
  const sessionId = parseConfirmToken(parsed.data.token);
  if (!sessionId) return;
  const { error } = await createSupabaseAdminClient().rpc("confirm_session", {
    p_session_id: sessionId,
    p_confirmed: parsed.data.answer === "yes",
    p_reason: parsed.data.reason ?? null,
  });
  if (error) {
    log.warn("confirm_by_token_failed", { code: error.code ?? null });
    return;
  }
  const locale = toLocale(await getLocale());
  redirect({ href: `/c/${encodeURIComponent(parsed.data.token)}?done=${parsed.data.answer}`, locale });
}
