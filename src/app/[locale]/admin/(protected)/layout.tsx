import { toLocale } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { requireArea } from "@/lib/auth/session";

// Per-user page: never prerender or cache.
export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Route group "(protected)" keeps /admin/login outside this guard.
export default async function AdminLayout({ children, params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireArea("admin", locale);
  const t = await getTranslations("dashboard.admin");
  return <AppShell title={t("title")}>{children}</AppShell>;
}
