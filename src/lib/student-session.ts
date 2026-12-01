import "server-only";
import { cookies } from "next/headers";
import { sign, verifySignature } from "@/lib/crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Students have no Supabase account. After phone + PIN they get a signed, httpOnly cookie
 * holding only their student id and expiry. Every read uses the service role, filtered to
 * that one student, and re-checks that the parent has not turned the PIN off.
 */
export const STUDENT_COOKIE = "stb_student";
const MAX_AGE_DAYS = 30;

export function studentCookieValue(studentId: string, now = Date.now()): { value: string; maxAge: number } {
  const exp = Math.floor(now / 1000) + MAX_AGE_DAYS * 86400;
  return { value: `${studentId}.${exp}.${sign(`student:${studentId}:${exp}`)}`, maxAge: MAX_AGE_DAYS * 86400 };
}

export function parseStudentCookie(value: string | undefined, now = Date.now()): string | null {
  if (!value) return null;
  const [studentId, exp, signature] = value.split(".");
  if (!studentId || !exp || !signature || !/^[0-9a-f-]{36}$/i.test(studentId)) return null;
  if (Number(exp) * 1000 < now) return null;
  try {
    return verifySignature(`student:${studentId}:${exp}`, signature) ? studentId : null;
  } catch {
    return null;
  }
}

export type StudentContext = { studentId: string; firstName: string; className: string };

export async function getStudentSession(): Promise<StudentContext | null> {
  const store = await cookies();
  const studentId = parseStudentCookie(store.get(STUDENT_COOKIE)?.value);
  if (!studentId) return null;
  const db = createSupabaseAdminClient();
  const [{ data: pin }, { data: student }] = await Promise.all([
    db.from("student_pins").select("enabled").eq("student_id", studentId).maybeSingle(),
    db.from("students").select("id, first_name, class").eq("id", studentId).maybeSingle(),
  ]);
  if (!pin?.enabled || !student) return null;
  return { studentId, firstName: student.first_name as string, className: student.class as string };
}
