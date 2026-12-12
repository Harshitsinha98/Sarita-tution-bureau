import { NextResponse, type NextRequest } from "next/server";
import { hashIdentifier } from "@/lib/auth/rate-limit";
import { getServerEnv } from "@/lib/env";
import { clientIp, isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapRequestDbError, tuitionRequestSchema } from "@/lib/validation/request";

/** Logged-in parent submits a tuition request (child + preferences + consent) in one call. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!getSupabasePublicConfig()) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });

  const parsed = tuitionRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ ok: false, error: "not_logged_in" }, { status: 401 });

  const secret = getServerEnv().RATE_LIMIT_HASH_SECRET;
  const ip = clientIp(request);
  const { data, error } = await supabase.rpc("submit_tuition_request", {
    p_parent_name: input.parentName,
    p_child_name: input.childName,
    p_class: input.classCode,
    p_board: input.board,
    p_subjects: input.subjects,
    p_locality_id: input.localityId ?? null,
    p_locality_text: input.localityText,
    p_preferred_slots: input.slots,
    p_budget_band: input.budgetBand,
    p_consent_version: input.consentVersion,
    p_whatsapp_opt_in: input.whatsappOptIn,
    p_utm: input.utm,
    p_ip_hash: secret && ip !== "unknown" ? hashIdentifier(ip, secret) : null,
    p_mode: input.mode,
  });

  if (error) {
    const code = mapRequestDbError(error.message);
    if (code === "generic") log.error("request_submit_failed", { code: error.code ?? null });
    return NextResponse.json({ ok: false, error: code }, { status: code === "generic" ? 500 : 400 });
  }
  log.info("request_submitted", { requestId: String(data) });
  return NextResponse.json({ ok: true, requestId: data });
}
