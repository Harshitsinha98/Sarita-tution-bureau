import { toLocale } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { requireArea } from "@/lib/auth/session";

// Per-user page: never prerender or cache.
export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function TeacherLayout({ children, params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireArea("teacher", locale);
  const t = await getTranslations("dashboard.teacher");
  return <AppShell title={t("title")}>{children}</AppShell>;
}
