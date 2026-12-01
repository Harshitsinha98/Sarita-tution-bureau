import "server-only";
import { cache } from "react";
import type { TeacherStatus } from "@/lib/domain";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type OwnTeacher = { id: string; status: TeacherStatus; photo_path: string | null };

/** The logged-in teacher's own row (RLS: teachers_select_own), or null if they have not applied. */
export const getOwnTeacher = cache(async (profileId: string): Promise<OwnTeacher | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("teachers").select("id, status, photo_path").eq("profile_id", profileId).maybeSingle();
  return (data as OwnTeacher | null) ?? null;
});
