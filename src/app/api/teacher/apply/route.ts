import { NextResponse, type NextRequest } from "next/server";
import { hashIdentifier } from "@/lib/auth/rate-limit";
import { encryptSecret } from "@/lib/crypto";
import { MissingConfigError, getServerEnv } from "@/lib/env";
import { clientIp, isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapTeacherDbError, payoutLast4, teacherApplicationSchema } from "@/lib/validation/teacher";

/** A logged-in (phone-verified) user applies to become a teacher. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!getSupabasePublicConfig()) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });

  const parsed = teacherApplicationSchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ ok: false, error: "not_logged_in" }, { status: 401 });

  let encrypted: string;
  let last4: string;
  if (input.payout.method === "keep") {
    const { data: saved } = await createSupabaseAdminClient()
      .from("teachers")
      .select("bank_or_upi_encrypted, bank_or_upi_last4")
      .eq("profile_id", claims.claims.sub)
      .maybeSingle();
    if (!saved?.bank_or_upi_encrypted) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
    encrypted = saved.bank_or_upi_encrypted as string;
    last4 = (saved.bank_or_upi_last4 as string | null) ?? "";
  } else {
    try {
      encrypted = encryptSecret(JSON.stringify(input.payout));
    } catch (error) {
      if (error instanceof MissingConfigError) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
      throw error;
    }
    last4 = payoutLast4(input.payout);
  }

  const secret = getServerEnv().RATE_LIMIT_HASH_SECRET;
  const ip = clientIp(request);
  const { error } = await supabase.rpc("submit_teacher_application", {
    p_full_name: input.fullName,
    p_qualification: input.qualification,
    p_experience_years: input.experienceYears,
    p_subjects: input.subjects,
    p_classes: input.classes,
    p_boards: input.boards,
    p_localities: input.localities,
    p_availability: input.availability,
    p_rate_expected_paise: input.rateRupees !== undefined ? input.rateRupees * 100 : null,
    p_bank_encrypted: encrypted,
    p_bank_last4: last4,
    p_references: input.references,
    p_agreement_version: input.agreementVersion,
    p_ip_hash: secret && ip !== "unknown" ? hashIdentifier(ip, secret) : null,
    p_teaches_home: input.teachesHome,
    p_teaches_online: input.teachesOnline,
  });
  if (error) {
    const code = mapTeacherDbError(error.message);
    if (code === "generic") log.error("teacher_apply_failed", { code: error.code ?? null });
    return NextResponse.json({ ok: false, error: code }, { status: code === "generic" ? 500 : 400 });
  }
  return NextResponse.json({ ok: true });
}
