import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { MissingConfigError } from "@/lib/env";
import { isSameOrigin } from "@/lib/http";
import { readLivenessChallenge } from "@/lib/liveness";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ALL_DOC_TYPES,
  DOC_MIME,
  MAX_DOC_BYTES,
  MAX_VIDEO_BYTES,
  VIDEO_MIME,
  acceptedKinds,
  magicMatches,
} from "@/lib/teacher-onboarding";

const fieldsSchema = z.object({
  type: z.enum(ALL_DOC_TYPES),
  idLast4: z.string().trim().regex(/^[0-9A-Za-z]{4}$/).optional(),
  livenessToken: z.string().max(200).optional(),
  graduationStatus: z.enum(["completed", "pursuing"]).optional(),
});

/** Strips codec parameters: "video/webm;codecs=vp8,opus" -> "video/webm". */
const baseMime = (mime: string) => mime.split(";")[0]!.trim().toLowerCase();

async function ownTeacher(profileId: string) {
  const db = createSupabaseAdminClient();
  const { data } = await db.from("teachers").select("id, status").eq("profile_id", profileId).maybeSingle();
  return { db, teacher: data as { id: string; status: string } | null };
}

/** Teacher uploads a photo, document or the live video to the private bucket. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "teacher") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const fields = fieldsSchema.safeParse({
    type: form?.get("type"),
    idLast4: (form?.get("idLast4") as string | null) || undefined,
    livenessToken: (form?.get("livenessToken") as string | null) || undefined,
    graduationStatus: (form?.get("graduationStatus") as string | null) || undefined,
  });
  if (!fields.success || !(file instanceof File)) return NextResponse.json({ ok: false, error: "generic" }, { status: 400 });
  const { type } = fields.data;
  if (type === "government_id" && !fields.data.idLast4) return NextResponse.json({ ok: false, error: "missing_last4" }, { status: 400 });

  const mime = baseMime(file.type);
  const kind = acceptedKinds(type);
  const ext = kind === "video" ? VIDEO_MIME[mime] : DOC_MIME[mime];
  if (!ext || (kind === "image" && ext === "pdf")) return NextResponse.json({ ok: false, error: "bad_type" }, { status: 400 });
  if (file.size > (kind === "video" ? MAX_VIDEO_BYTES : MAX_DOC_BYTES)) return NextResponse.json({ ok: false, error: "too_large" }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!magicMatches(bytes, mime)) return NextResponse.json({ ok: false, error: "bad_type" }, { status: 400 });

  try {
    const { db, teacher } = await ownTeacher(profile.id);
    if (!teacher || teacher.status === "blocked") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

    let meta: Record<string, string> = {};
    if (type === "liveness_video") {
      const code = fields.data.livenessToken ? readLivenessChallenge(fields.data.livenessToken, teacher.id) : null;
      if (!code) return NextResponse.json({ ok: false, error: "liveness_expired" }, { status: 400 });
      meta = { code };
    }

    const path = `${teacher.id}/${type}-${randomUUID()}.${ext}`;
    const upload = await db.storage.from("teacher-docs").upload(path, bytes, { contentType: mime, upsert: false });
    if (upload.error) throw new Error(`upload: ${upload.error.message}`);

    if (type === "photo") {
      const { error } = await db.from("teachers").update({ photo_path: path }).eq("id", teacher.id);
      if (error) throw new Error(`photo: ${error.message}`);
    }
    if (type === "graduation" && fields.data.graduationStatus) {
      const { error } = await db.from("teachers").update({ graduation_status: fields.data.graduationStatus }).eq("id", teacher.id);
      if (error) throw new Error(`graduation: ${error.message}`);
    }
    const { data: row, error } = await db
      .from("teacher_documents")
      .insert({ teacher_id: teacher.id, type, storage_path: path, id_last4: fields.data.idLast4 ?? null, meta })
      .select("id, type, review_status, review_note, created_at")
      .single();
    if (error) throw new Error(`document row: ${error.message}`);
    return NextResponse.json({ ok: true, document: row });
  } catch (error) {
    if (error instanceof MissingConfigError) return NextResponse.json({ ok: false, error: "generic" }, { status: 503 });
    log.error("teacher_document_upload_failed", { message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return NextResponse.json({ ok: false, error: "generic" }, { status: 500 });
  }
}

/** Removes an own upload that the admin has not approved (e.g. a wrong certificate). */
export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "teacher") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false, error: "generic" }, { status: 400 });
  try {
    const { db, teacher } = await ownTeacher(profile.id);
    if (!teacher || teacher.status === "blocked") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    const { data: doc } = await db
      .from("teacher_documents")
      .select("id, storage_path, review_status, type")
      .eq("id", id)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (!doc || doc.review_status === "approved" || doc.type === "photo") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    await db.storage.from("teacher-docs").remove([doc.storage_path as string]);
    const { error } = await db.from("teacher_documents").delete().eq("id", doc.id);
    if (error) throw new Error(`delete: ${error.code ?? ""}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    log.error("teacher_document_delete_failed", { message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return NextResponse.json({ ok: false, error: "generic" }, { status: 500 });
  }
}
