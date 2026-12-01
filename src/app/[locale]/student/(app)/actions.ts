"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { log } from "@/lib/log";
import { getStudentSession } from "@/lib/student-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Student ticks "done" on their own homework. Ownership is checked through the session → assignment → student chain. */
export async function markHomeworkDone(formData: FormData): Promise<void> {
  const homeworkId = z.uuid().safeParse(formData.get("homeworkId"));
  if (!homeworkId.success) return;
  const session = await getStudentSession();
  if (!session) return;
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("homework")
    .select("id, sessions!inner(assignments!inner(student_id))")
    .eq("id", homeworkId.data)
    .eq("sessions.assignments.student_id", session.studentId)
    .maybeSingle();
  if (!data) return;
  const { error } = await db.from("homework").update({ student_done_at: new Date().toISOString() }).eq("id", homeworkId.data).is("student_done_at", null);
  if (error) log.error("student_homework_failed", { code: error.code ?? null });
  refresh();
}
