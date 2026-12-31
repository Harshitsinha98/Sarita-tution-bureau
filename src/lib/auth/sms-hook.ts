import "server-only";
import { Webhook } from "standardwebhooks";
import { z } from "zod";
import { log } from "@/lib/log";
import { normalizeIndianPhone } from "@/lib/phone";
import type { OtpChannel, OtpSmsProvider } from "@/lib/sms/provider";
import type { RateLimiter } from "./rate-limit";

/**
 * Supabase Auth "Send SMS" hook. Supabase generates the OTP (and stores only its hash);
 * this handler verifies the Standard Webhooks signature, applies the per-phone send limit
 * and hands the code to the SMS provider. The OTP is never logged or stored here.
 * Response format: https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
 */

const payloadSchema = z.object({
  user: z.object({ phone: z.string().min(8).max(20) }),
  sms: z.object({ otp: z.string().regex(/^\d{4,10}$/) }),
});

export type HookResult = { status: number; body: Record<string, unknown> };

function hookError(status: number, message: string): HookResult {
  return { status, body: { error: { http_code: status, message } } };
}

export async function handleSendSmsHook(input: {
  rawBody: string;
  headers: Record<string, string>;
  secret: string;
  limiter: RateLimiter;
  provider: OtpSmsProvider;
  /** The channel the user picked on the login screen, if any (WhatsApp provider only). */
  preferredChannel?: (phoneE164: string) => Promise<OtpChannel | null>;
}): Promise<HookResult> {
  let payload: unknown;
  try {
    const wh = new Webhook(input.secret.replace(/^v1,whsec_/, ""));
    payload = wh.verify(input.rawBody, input.headers);
  } catch {
    log.warn("sms_hook_bad_signature");
    return hookError(401, "Invalid signature");
  }

  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return hookError(400, "Invalid payload");

  const phone = normalizeIndianPhone(
    parsed.data.user.phone.startsWith("+") ? parsed.data.user.phone : `+${parsed.data.user.phone}`,
  );
  if (!phone) return hookError(400, "Only Indian mobile numbers are supported");

  const limit = await input.limiter.consume("hook_send", { subject: phone });
  if (limit.retryAfter > 0) {
    log.warn("sms_hook_rate_limited", { retryAfter: limit.retryAfter });
    return hookError(429, "Too many OTP requests. Please try again later.");
  }

  let preferred: OtpChannel | undefined;
  if (input.preferredChannel) {
    // A failed lookup must not block the login: fall back to the provider's default channel.
    preferred = (await input.preferredChannel(phone).catch(() => null)) ?? undefined;
  }

  const result = preferred
    ? await input.provider.sendOtp(phone, parsed.data.sms.otp, preferred)
    : await input.provider.sendOtp(phone, parsed.data.sms.otp);
  if (!result.ok) {
    log.error("sms_hook_send_failed", { provider: input.provider.name, reason: result.reason });
    return hookError(502, "Could not send the OTP");
  }

  return { status: 200, body: {} };
}
