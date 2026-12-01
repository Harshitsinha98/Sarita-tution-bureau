import { CalendarCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/EmptyState";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";

type Props = { params: Promise<{ locale: string }> };

export default async function TeacherHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("teacher", locale);
  const t = await getTranslations("teacher");
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{profile.fullName ? t("greeting", { name: profile.fullName }) : t("greetingNoName")}</h1>
      <EmptyState icon={CalendarCheck} title={t("emptyTitle")} body={t("emptyBody")} />
    </div>
  );
}
