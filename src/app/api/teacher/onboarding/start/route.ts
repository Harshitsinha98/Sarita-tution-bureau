import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapTeacherDbError } from "@/lib/validation/teacher";

const schema = z.object({ fullName: z.string().trim().min(1).max(80) });

/** First screen of the teacher form: creates the draft application so documents can be uploaded. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!getSupabasePublicConfig())
    return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ ok: false, error: "not_logged_in" }, { status: 401 });

  const { error } = await supabase.rpc("start_teacher_application", { p_full_name: parsed.data.fullName });
  if (error) {
    const code = mapTeacherDbError(error.message);
    if (code === "generic") log.error("teacher_start_failed", { code: error.code ?? null });
    return NextResponse.json({ ok: false, error: code }, { status: code === "generic" ? 500 : 400 });
  }
  return NextResponse.json({ ok: true });
}
