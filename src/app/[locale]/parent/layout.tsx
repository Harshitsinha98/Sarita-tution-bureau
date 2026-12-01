import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";

// Per-user page: never prerender or cache.
export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function ParentLayout({ children, params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireArea("parent", locale);
  const t = await getTranslations("parent");
  return (
    <AppShell
      title={t("title")}
      nav={[
        { href: "/parent", label: t("nav.home"), icon: "home" },
        { href: "/parent/classes", label: t("nav.classes"), icon: "today" },
        { href: "/parent/payments", label: t("nav.payments"), icon: "payments" },
        { href: "/parent/reports", label: t("nav.reports"), icon: "reports" },
        { href: "/parent/account", label: t("nav.account"), icon: "settings" },
      ]}
    >
      {children}
    </AppShell>
  );
}
