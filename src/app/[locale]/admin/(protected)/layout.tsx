import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AdminChrome } from "@/components/admin/AdminChrome";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { adminNavGroups, type NavBadges } from "./nav";

// Per-user page: never prerender or cache.
export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Sidebar badges: cheap head-only counts, read through the staff member's RLS session. */
async function loadBadges(): Promise<NavBadges> {
  const db = await createSupabaseServerClient();
  const head = { count: "exact" as const, head: true };
  const [alerts, requests, messages, teachers, payouts] = await Promise.all([
    db.from("alerts").select("id", head).eq("status", "open"),
    db.from("requests").select("id", head).eq("status", "new"),
    db.from("notification_log").select("id", head).eq("status", "manual_pending"),
    db
      .from("teachers")
      .select("id", head)
      .in("status", ["applied", "documents_verified", "interview_or_demo_done"]),
    db.from("payouts").select("id", head).eq("status", "pending"),
  ]);
  return {
    alerts: alerts.count ?? 0,
    requests: requests.count ?? 0,
    messages: messages.count ?? 0,
    teachers: teachers.count ?? 0,
    payouts: payouts.count ?? 0,
  };
}

// Route group "(protected)" keeps /admin/login outside this guard.
export default async function AdminLayout({ children, params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const profile = await requireArea("admin", locale);
  const t = await getTranslations("admin");
  const badges = await loadBadges().catch(() => ({
    alerts: 0,
    requests: 0,
    messages: 0,
    teachers: 0,
    payouts: 0,
  }));
  return (
    <AdminChrome
      groups={adminNavGroups((key) => t(key as "nav.home"), badges)}
      user={{
        name: profile.fullName ?? t("title"),
        role: profile.role === "admin" ? t("roleAdmin") : t("roleOps"),
      }}
      aiConfigured={Boolean(getServerEnv().OPENAI_API_KEY)}
      logoutAction="/api/auth/signout"
      locale={locale}
    >
      {children}
    </AdminChrome>
  );
}
