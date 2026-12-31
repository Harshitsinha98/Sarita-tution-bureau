import { NextResponse, type NextRequest } from "next/server";
import { getOtpChannelStore } from "@/lib/auth/otp-channel";
import { getRateLimiter } from "@/lib/auth/rate-limit";
import { MissingConfigError } from "@/lib/env";
import { apiError, clientIp, isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { normalizeIndianPhone } from "@/lib/phone";
import { otpChannelOptionsRuntime, resolveOtpChannel } from "@/lib/sms/provider";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendOtpSchema } from "@/lib/validation/auth";

/**
 * Starts phone-OTP login for parents and teachers. The response is identical whether or not
 * the number already has an account, so it cannot be used to discover registered numbers.
 *
 * With WhatsApp OTP on, the body may ask for `channel: "sms"` ("send by SMS" on the login screen).
 * The choice is stored on this send's rate-limit row for the Send SMS hook to read. The response
 * tells the screen which channel was used and whether SMS is available.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return apiError("forbidden", 403);

  const parsed = sendOtpSchema.safeParse(await readJson(request));
  const phone = parsed.success ? normalizeIndianPhone(parsed.data.phone) : null;
  if (!phone) return apiError("invalid_phone", 400);

  try {
    const limit = await getRateLimiter().consume("send", { subject: phone, ip: clientIp(request) });
    if (limit.retryAfter > 0) return apiError("rate_limited", 429, { retryAfter: limit.retryAfter });

    const options = await otpChannelOptionsRuntime();
    const channel = resolveOtpChannel(options, parsed.success ? parsed.data.channel : undefined);
    if (options.defaultChannel === "whatsapp" && limit.attemptId) {
      // Best effort: if this fails, the hook uses WhatsApp, the default.
      await getOtpChannelStore()
        .remember(limit.attemptId, channel)
        .catch(() => log.warn("otp_channel_save_failed"));
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithOtp({
      phone,
      options: { channel: "sms", shouldCreateUser: true },
    });
    if (error) {
      if (error.status === 429) return apiError("rate_limited", 429, { retryAfter: 60 });
      log.warn("otp_send_failed", { status: error.status ?? null, code: error.code ?? null });
      return apiError("generic", 502);
    }
    return NextResponse.json({
      ok: true,
      channel,
      whatsappAvailable: options.defaultChannel === "whatsapp",
      smsAvailable: options.smsAvailable,
    });
  } catch (error) {
    if (error instanceof MissingConfigError) return apiError("not_configured", 503);
    log.error("otp_send_error", { message: error instanceof Error ? error.message : "unknown" });
    return apiError("generic", 500);
  }
}
