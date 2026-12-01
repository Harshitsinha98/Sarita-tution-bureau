import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getRateLimiter } from "@/lib/auth/rate-limit";
import { verifyPin } from "@/lib/crypto";
import { MissingConfigError } from "@/lib/env";
import { clientIp, isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { normalizeIndianPhone } from "@/lib/phone";
import { STUDENT_COOKIE, studentCookieValue } from "@/lib/student-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const schema = z.object({ phone: z.string().min(10).max(20), pin: z.string().regex(/^\d{4}$/) });

/** Student login with the parent's phone number + the child's 4-digit PIN. Same error for every failure. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await readJson(request));
  const phone = parsed.success ? normalizeIndianPhone(parsed.data.phone) : null;
  if (!parsed.success || !phone) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });

  try {
    const limiter = getRateLimiter();
    const limit = await limiter.consume("verify", { subject: `student:${phone}`, ip: clientIp(request) });
    if (limit.retryAfter > 0) return NextResponse.json({ ok: false, error: "rate_limited", retryAfter: limit.retryAfter }, { status: 429 });

    const db = createSupabaseAdminClient();
    const { data: profile } = await db.from("profiles").select("id, is_active").eq("phone", phone).eq("role", "parent").maybeSingle();
    let studentId: string | null = null;
    if (profile?.is_active) {
      const { data: parent } = await db.from("parents").select("id").eq("profile_id", profile.id).maybeSingle();
      if (parent) {
        const { data: pins } = await db.from("student_pins").select("student_id, pin_hash, students!inner(parent_id)").eq("enabled", true).eq("students.parent_id", parent.id);
        studentId = ((pins ?? []) as { student_id: string; pin_hash: string }[]).find((p) => verifyPin(parsed.data.pin, p.pin_hash))?.student_id ?? null;
      }
    }
    if (!studentId) return NextResponse.json({ ok: false, error: "invalid" }, { status: 401 });

    if (limit.attemptId) await limiter.markSuccess(limit.attemptId);
    await db.from("student_pins").update({ last_login_at: new Date().toISOString() }).eq("student_id", studentId);
    const cookie = studentCookieValue(studentId);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(STUDENT_COOKIE, cookie.value, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: cookie.maxAge });
    return response;
  } catch (error) {
    if (error instanceof MissingConfigError) return NextResponse.json({ ok: false, error: "invalid" }, { status: 503 });
    log.error("student_login_failed", { message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 500 });
  }
}
