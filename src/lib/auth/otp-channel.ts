import "server-only";
import { requireEnv } from "@/lib/env";
import type { OtpChannel } from "@/lib/sms/provider";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashIdentifier } from "./rate-limit";

/**
 * Supabase does not tell the Send SMS hook which channel the user wanted, so the send route stores
 * it on its own `otp_attempts` row (kind `send`) and the hook reads the latest one for the phone.
 * Only a hash of the phone is stored, as for the rate limits.
 */

/** How long a stored choice applies. The hook runs within seconds of the send route. */
export const CHANNEL_CHOICE_MAX_AGE_MS = 2 * 60_000;

export interface OtpChannelStore {
  remember(attemptId: string, channel: OtpChannel): Promise<void>;
  latest(phoneE164: string): Promise<OtpChannel | null>;
}

export function getOtpChannelStore(): OtpChannelStore {
  const { RATE_LIMIT_HASH_SECRET: secret } = requireEnv("RATE_LIMIT_HASH_SECRET");
  const db = createSupabaseAdminClient();
  return {
    async remember(attemptId, channel) {
      const { error } = await db.from("otp_attempts").update({ channel }).eq("id", attemptId);
      if (error) throw new Error(`otp channel save failed: ${error.code ?? "unknown"}`);
    },
    async latest(phoneE164) {
      const since = new Date(Date.now() - CHANNEL_CHOICE_MAX_AGE_MS).toISOString();
      const { data, error } = await db
        .from("otp_attempts")
        .select("channel")
        .eq("kind", "send")
        .eq("subject_hash", hashIdentifier(phoneE164, secret))
        .gte("created_at", since)
        .not("channel", "is", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`otp channel lookup failed: ${error.code ?? "unknown"}`);
      const channel = (data as { channel?: string } | null)?.channel;
      return channel === "whatsapp" || channel === "sms" ? channel : null;
    },
  };
}
