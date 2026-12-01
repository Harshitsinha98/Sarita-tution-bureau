import { NextResponse, type NextRequest } from "next/server";
import { getRateLimiter } from "@/lib/auth/rate-limit";
import { MissingConfigError } from "@/lib/env";
import { apiError, clientIp, isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { normalizeIndianPhone } from "@/lib/phone";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifyOtpSchema } from "@/lib/validation/auth";

/** Verifies the 6-digit code. On success Supabase sets the session cookies on this response. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return apiError("forbidden", 403);

  const parsed = verifyOtpSchema.safeParse(await readJson(request));
  if (!parsed.success) return apiError("invalid_code", 400);
  const phone = normalizeIndianPhone(parsed.data.phone);
  if (!phone) return apiError("invalid_phone", 400);

  try {
    const limiter = getRateLimiter();
    const limit = await limiter.consume("verify", { subject: phone, ip: clientIp(request) });
    if (limit.retryAfter > 0) return apiError("too_many_attempts", 429, { retryAfter: limit.retryAfter });

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.verifyOtp({ phone, token: parsed.data.code, type: "sms" });
    if (error || !data.user) {
      if (error?.status === 429) return apiError("too_many_attempts", 429, { retryAfter: 300 });
      return apiError("invalid_code", 400);
    }
    if (limit.attemptId) await limiter.markSuccess(limit.attemptId);

    const { data: profile } = await supabase
      .from("profiles")
      .select("is_active")
      .eq("id", data.user.id)
      .maybeSingle();
    if (!profile || profile.is_active !== true) {
      await supabase.auth.signOut();
      return apiError("account_blocked", 403);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof MissingConfigError) return apiError("not_configured", 503);
    log.error("otp_verify_error", { message: error instanceof Error ? error.message : "unknown" });
    return apiError("generic", 500);
  }
}
