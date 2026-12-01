import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/session";
import { MissingConfigError } from "@/lib/env";
import { isSameOrigin } from "@/lib/http";
import { log } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const fieldsSchema = z.object({
  type: z.enum(["photo", "government_id", "qualification_proof", "police_verification", "other"]),
  idLast4: z.string().trim().regex(/^[0-9A-Za-z]{4}$/).optional(),
});

/** Does the file start with the signature of its claimed type? (Stops renamed executables.) */
function magicMatches(bytes: Uint8Array, mime: string): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (mime === "image/jpeg") return starts(0xff, 0xd8, 0xff);
  if (mime === "image/png") return starts(0x89, 0x50, 0x4e, 0x47);
  if (mime === "image/webp") return starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45;
  if (mime === "application/pdf") return starts(0x25, 0x50, 0x44, 0x46);
  return false;
}

/** Teacher uploads a photo or verification document to the private bucket. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "teacher") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const fields = fieldsSchema.safeParse({
    type: form?.get("type"),
    idLast4: (form?.get("idLast4") as string | null) || undefined,
  });
  if (!fields.success || !(file instanceof File)) return NextResponse.json({ ok: false, error: "generic" }, { status: 400 });
  if (fields.data.type === "government_id" && !fields.data.idLast4) {
    return NextResponse.json({ ok: false, error: "missing_last4" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) return NextResponse.json({ ok: false, error: "too_large" }, { status: 400 });
  const ext = TYPES[file.type];
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!ext || !magicMatches(bytes, file.type)) return NextResponse.json({ ok: false, error: "bad_type" }, { status: 400 });
  if (fields.data.type === "photo" && ext === "pdf") return NextResponse.json({ ok: false, error: "bad_type" }, { status: 400 });

  try {
    const db = createSupabaseAdminClient();
    const { data: teacher } = await db.from("teachers").select("id, status").eq("profile_id", profile.id).maybeSingle();
    if (!teacher || teacher.status === "blocked") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

    const path = `${teacher.id}/${fields.data.type}-${randomUUID()}.${ext}`;
    const upload = await db.storage.from("teacher-docs").upload(path, bytes, { contentType: file.type, upsert: false });
    if (upload.error) throw new Error(`upload: ${upload.error.message}`);

    if (fields.data.type === "photo") {
      const { error } = await db.from("teachers").update({ photo_path: path }).eq("id", teacher.id);
      if (error) throw new Error(`photo: ${error.message}`);
    }
    const { error } = await db.from("teacher_documents").insert({
      teacher_id: teacher.id,
      type: fields.data.type,
      storage_path: path,
      id_last4: fields.data.idLast4 ?? null,
    });
    if (error) throw new Error(`document row: ${error.message}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof MissingConfigError) return NextResponse.json({ ok: false, error: "generic" }, { status: 503 });
    log.error("teacher_document_upload_failed", { message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return NextResponse.json({ ok: false, error: "generic" }, { status: 500 });
  }
}
