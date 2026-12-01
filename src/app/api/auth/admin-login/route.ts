import { NextResponse, type NextRequest } from "next/server";
import { getRateLimiter } from "@/lib/auth/rate-limit";
import { STAFF_ROLES, isRole } from "@/lib/auth/roles";
import { MissingConfigError } from "@/lib/env";
import { apiError, clientIp, isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { adminLoginSchema } from "@/lib/validation/auth";

/** Email + password login for admin and ops staff. Non-staff accounts get the same generic error. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return apiError("forbidden", 403);

  const parsed = adminLoginSchema.safeParse(await readJson(request));
  if (!parsed.success) return apiError("invalid_credentials", 400);
  const { email, password } = parsed.data;

  try {
    const limiter = getRateLimiter();
    const limit = await limiter.consume("admin_login", { subject: email, ip: clientIp(request) });
    if (limit.retryAfter > 0) return apiError("too_many_attempts", 429, { retryAfter: limit.retryAfter });

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) return apiError("invalid_credentials", 401);

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", data.user.id)
      .maybeSingle();
    const isStaff = profile?.is_active === true && isRole(profile.role) && STAFF_ROLES.includes(profile.role);
    if (!isStaff) {
      await supabase.auth.signOut();
      return apiError("invalid_credentials", 401);
    }

    if (limit.attemptId) await limiter.markSuccess(limit.attemptId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof MissingConfigError) return apiError("not_configured", 503);
    log.error("admin_login_error", { message: error instanceof Error ? error.message : "unknown" });
    return apiError("generic", 500);
  }
}
