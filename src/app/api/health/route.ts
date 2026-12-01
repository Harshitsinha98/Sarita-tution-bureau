import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/** Liveness + Supabase connectivity check. Reports status only, never configuration values. */
export async function GET() {
  const config = getSupabasePublicConfig();
  if (!config) return NextResponse.json({ ok: true, supabase: "not_configured" });

  try {
    const supabase = createClient(config.url, config.anonKey, { auth: { persistSession: false } });
    const { error } = await supabase.from("app_settings").select("key").limit(1);
    return NextResponse.json({ ok: !error, supabase: error ? "error" : "ok" }, { status: error ? 503 : 200 });
  } catch {
    return NextResponse.json({ ok: false, supabase: "error" }, { status: 503 });
  }
}
