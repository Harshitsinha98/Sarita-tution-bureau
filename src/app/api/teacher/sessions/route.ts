import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { isSameOrigin, readJson } from "@/lib/http";
import { log } from "@/lib/log";
import { queueNotification } from "@/lib/notifications/queue";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check_in"), sessionId: z.uuid() }),
  z.object({
    action: z.literal("mark"),
    sessionId: z.uuid(),
    clientMarkId: z.uuid(),
    held: z.boolean(),
    topicIds: z.array(z.uuid()).max(10).default([]),
    topicText: z.string().max(500).default(""),
    homeworkGiven: z.boolean().default(false),
    homeworkText: z.string().max(500).default(""),
    prevHomework: z.enum(["done", "partial", "not_done"]).nullable().default(null),
  }),
]);

/**
 * Teacher check-in and after-class mark. A JSON route (not a Server Action) so the teacher's
 * offline queue can retry it; clientMarkId makes retries idempotent.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "teacher") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  const input = parsed.data;
  const supabase = await createSupabaseServerClient();

  if (input.action === "check_in") {
    const { data, error } = await supabase.rpc("teacher_check_in", { p_session_id: input.sessionId });
    if (error) return NextResponse.json({ ok: false, error: error.message.includes("not_markable") ? "not_markable" : "generic" }, { status: 400 });
    return NextResponse.json({ ok: true, arrivalAt: data });
  }

  const { data, error } = await supabase.rpc("teacher_mark_session", {
    p_session_id: input.sessionId,
    p_held: input.held,
    p_topic_ids: input.topicIds,
    p_topic_text: input.topicText,
    p_homework_given: input.homeworkGiven,
    p_homework_text: input.homeworkText,
    p_prev_homework: input.prevHomework,
    p_client_mark_id: input.clientMarkId,
  });
  if (error) {
    const code = error.message.includes("not_markable") ? "not_markable" : "generic";
    if (code === "generic") log.error("session_mark_failed", { code: error.code ?? null });
    return NextResponse.json({ ok: false, error: code }, { status: 400 });
  }
  if (data === "held" || data === "student_absent") {
    await queueNotification({ template: "session_confirm_request", relatedId: input.sessionId, dedupeKey: `confirm:${input.sessionId}` });
  }
  return NextResponse.json({ ok: true, result: data });
}
