import { CalendarCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/EmptyState";
import { TeacherPending } from "@/components/teacher/TeacherPending";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOwnTeacher } from "@/lib/teacher";

type Props = { params: Promise<{ locale: string }> };

export default async function TeacherHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("teacher", locale);
  const teacher = await getOwnTeacher(profile.id);
  const t = await getTranslations("teacher");

  if (!teacher || teacher.status !== "approved") {
    const supabase = await createSupabaseServerClient();
    const { data: docs } = teacher
      ? await supabase.from("teacher_documents").select("id, type, verified_at").eq("teacher_id", teacher.id).order("created_at")
      : { data: [] };
    return <TeacherPending status={teacher?.status ?? null} documents={(docs ?? []) as never} />;
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{profile.fullName ? t("greeting", { name: profile.fullName }) : t("greetingNoName")}</h1>
      <EmptyState icon={CalendarCheck} title={t("emptyTitle")} body={t("emptyBody")} />
    </div>
  );
}
