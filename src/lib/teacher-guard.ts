import "server-only";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { requireArea, type CurrentProfile } from "@/lib/auth/session";
import { getOwnTeacher, type OwnTeacher } from "@/lib/teacher";

/** Teacher sub-pages are only for approved teachers; others go to /teacher (application status). */
export async function requireApprovedTeacher(locale: Locale): Promise<{ profile: CurrentProfile; teacher: OwnTeacher }> {
  const profile = await requireArea("teacher", locale);
  const teacher = await getOwnTeacher(profile.id);
  if (!teacher || teacher.status !== "approved") return redirect({ href: "/teacher", locale });
  return { profile, teacher };
}
