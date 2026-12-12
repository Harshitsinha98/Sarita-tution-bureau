import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { safeNextPath } from "@/lib/config";
import { isSameOrigin } from "@/lib/http";
import { log } from "@/lib/log";
import { isValidMeetingUrl } from "@/lib/modes";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({ sessionId: z.uuid(), back: z.string().max(200).optional() });

/**
 * Opens an online class. A form POST from the teacher or parent app (not a link), so link
 * previews and other sites cannot trigger it. `join_session` checks that the caller teaches or
 * owns the session, that it is online and inside the join window, records the first join time
 * (for the teacher this is the arrival time and sets the late flag), and returns the meeting URL.
 * The meeting URL itself is never shown in the UI.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const parsed = schema.safeParse({
    sessionId: form?.get("sessionId") ?? undefined,
    back: form?.get("back") ?? undefined,
  });
  const back = (parsed.success && safeNextPath(parsed.data.back)) || "/";
  const fail = (code: string) => {
    const url = new URL(back, request.url);
    url.searchParams.set("join", code);
    return NextResponse.redirect(url, 303);
  };
  if (!parsed.success) return fail("invalid");
  if (!getSupabasePublicConfig()) return fail("not_configured");

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(back)}`, request.url), 303);

  const { data, error } = await supabase.rpc("join_session", { p_session_id: parsed.data.sessionId });
  if (error) {
    const code = ["not_joinable", "not_online", "session_not_found"].find((c) => error.message.includes(c)) ?? "generic";
    if (code === "generic") log.error("join_session_failed", { code: error.code ?? null });
    return fail(code);
  }
  const url = typeof data === "string" ? data : "";
  if (!isValidMeetingUrl(url)) return fail("generic");
  return NextResponse.redirect(url, 303);
}
