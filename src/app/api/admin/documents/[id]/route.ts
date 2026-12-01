import { NextResponse, type NextRequest } from "next/server";
import { writeAudit } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth/session";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Staff opens a teacher document. Every view is audit-logged, then the browser is sent to a
 * 60-second signed URL. The URL itself is never logged or stored.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/admin/documents/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false }, { status: 400 });
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "admin" && profile.role !== "ops")) return NextResponse.json({ ok: false }, { status: 403 });

  const db = createSupabaseAdminClient();
  const { data: doc } = await db.from("teacher_documents").select("id, teacher_id, type, storage_path").eq("id", id).maybeSingle();
  if (!doc) return NextResponse.json({ ok: false }, { status: 404 });

  try {
    await writeAudit({
      actorId: profile.id,
      action: "document_viewed",
      entityType: "teacher_document",
      entityId: doc.id,
      details: { teacher_id: doc.teacher_id, type: doc.type },
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  const { data, error } = await db.storage.from("teacher-docs").createSignedUrl(doc.storage_path, 60);
  if (error || !data) {
    log.error("document_signed_url_failed", { documentId: doc.id });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  const response = NextResponse.redirect(data.signedUrl, 302);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
