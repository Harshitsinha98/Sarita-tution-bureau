import "server-only";
import { createHmac } from "node:crypto";
import { requireEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * OTP and login rate limits, enforced atomically in Postgres by `public.otp_consume`
 * (see supabase/migrations). Limits are read from `app_settings`:
 *   send:        otp_send_max per phone and otp_ip_send_max per IP, per otp_window_min minutes
 *   hook_send:   otp_send_max per phone (applies even if someone calls Supabase Auth directly)
 *   verify:      otp_verify_max wrong codes per phone, otp_ip_verify_max per IP
 *   admin_login: admin_login_max per email, admin_login_ip_max per IP
 * Phones, emails and IPs are stored only as keyed HMAC hashes.
 */

export type RateLimitKind = "send" | "hook_send" | "verify" | "admin_login";

export type ConsumeResult = { attemptId: string | null; retryAfter: number };

export interface RateLimiter {
  consume(kind: RateLimitKind, ids: { subject?: string; ip?: string }): Promise<ConsumeResult>;
  markSuccess(attemptId: string): Promise<void>;
}

export function hashIdentifier(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value.trim().toLowerCase()).digest("hex");
}

export function getRateLimiter(): RateLimiter {
  const { RATE_LIMIT_HASH_SECRET: secret } = requireEnv("RATE_LIMIT_HASH_SECRET");
  const db = createSupabaseAdminClient();

  return {
    async consume(kind, ids) {
      const { data, error } = await db.rpc("otp_consume", {
        p_kind: kind,
        p_subject_hash: ids.subject ? hashIdentifier(ids.subject, secret) : null,
        p_ip_hash: ids.ip && ids.ip !== "unknown" ? hashIdentifier(ids.ip, secret) : null,
      });
      if (error) throw new Error(`otp_consume failed: ${error.code ?? "unknown"}`);
      const row = (Array.isArray(data) ? data[0] : data) as
        | { attempt_id: string | null; retry_after_seconds: number }
        | undefined;
      if (!row) throw new Error("otp_consume returned no row");
      return { attemptId: row.attempt_id, retryAfter: row.retry_after_seconds };
    },
    async markSuccess(attemptId) {
      const { error } = await db.rpc("otp_mark_success", { p_attempt_id: attemptId });
      if (error) throw new Error(`otp_mark_success failed: ${error.code ?? "unknown"}`);
    },
  };
}

export function retryAfterMinutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}
