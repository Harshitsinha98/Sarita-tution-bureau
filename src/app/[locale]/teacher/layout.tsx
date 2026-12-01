import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import type { NavItem } from "@/components/PanelNav";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { getOwnTeacher } from "@/lib/teacher";

// Per-user page: never prerender or cache.
export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function TeacherLayout({ children, params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const profile = await requireArea("teacher", locale);
  const teacher = await getOwnTeacher(profile.id);
  const t = await getTranslations();
  const nav: NavItem[] | undefined =
    teacher?.status === "approved"
      ? [
          { href: "/teacher", label: t("tp.nav.today"), icon: "today" },
          { href: "/teacher/offers", label: t("tp.nav.offers"), icon: "requests" },
          { href: "/teacher/students", label: t("tp.nav.students"), icon: "students" },
          { href: "/teacher/earnings", label: t("tp.nav.earnings"), icon: "payouts" },
        ]
      : undefined;
  return (
    <AppShell title={t("teacher.title")} nav={nav}>
      {children}
    </AppShell>
  );
}
