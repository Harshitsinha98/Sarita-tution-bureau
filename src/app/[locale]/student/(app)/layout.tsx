import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { getStudentSession } from "@/lib/student-session";

export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function StudentLayout({ children, params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const session = await getStudentSession();
  if (!session) return redirect({ href: "/student/login", locale });
  const t = await getTranslations("student");
  return (
    <AppShell title={t("title")} logoutAction="/api/student/logout">
      {children}
    </AppShell>
  );
}
