import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth/session";
import { issueLivenessChallenge } from "@/lib/liveness";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Digits for the live video, signed for this teacher (valid 15 minutes). */
export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "teacher")
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { data: teacher } = await createSupabaseAdminClient()
    .from("teachers")
    .select("id, status")
    .eq("profile_id", profile.id)
    .maybeSingle();
  if (!teacher || teacher.status === "blocked")
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const challenge = issueLivenessChallenge(teacher.id as string);
  return NextResponse.json({ ok: true, ...challenge }, { headers: { "Cache-Control": "no-store" } });
}
