import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { adminNav } from "./nav";

// Per-user page: never prerender or cache.
export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Route group "(protected)" keeps /admin/login outside this guard.
export default async function AdminLayout({ children, params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireArea("admin", locale);
  const t = await getTranslations("admin");
  return (
    <AppShell title={t("title")} nav={adminNav((key) => t(key as "nav.home"))}>
      {children}
    </AppShell>
  );
}
