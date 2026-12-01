import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Teacher profile photo for staff, the teacher, and parents with a demo/assignment with them. */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/teacher-photo/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !getSupabasePublicConfig()) return new NextResponse(null, { status: 404 });
  const supabase = await createSupabaseServerClient();
  const { data: allowed } = await supabase.rpc("can_view_teacher_photo", { p_teacher_id: id });
  if (allowed !== true) return new NextResponse(null, { status: 404 });

  const admin = createSupabaseAdminClient();
  const { data: teacher } = await admin.from("teachers").select("photo_path").eq("id", id).maybeSingle();
  if (!teacher?.photo_path) return new NextResponse(null, { status: 404 });
  const { data: file } = await admin.storage.from("teacher-docs").download(teacher.photo_path as string);
  if (!file) return new NextResponse(null, { status: 404 });
  return new NextResponse(file, {
    headers: { "Content-Type": file.type || "image/jpeg", "Cache-Control": "private, max-age=3600" },
  });
}
