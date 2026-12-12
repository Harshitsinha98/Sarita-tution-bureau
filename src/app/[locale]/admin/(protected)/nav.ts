import type { NavItem } from "@/components/PanelNav";

type T = (key: `nav.${string}`) => string;

/** Admin sections in display order. Each one has a page under app/[locale]/admin/(protected). */
export function adminNav(t: T): NavItem[] {
  return [
    { href: "/admin", label: t("nav.home"), icon: "home" },
    { href: "/admin/alerts", label: t("nav.alerts"), icon: "alerts" },
    { href: "/admin/requests", label: t("nav.requests"), icon: "requests" },
    { href: "/admin/today", label: t("nav.today"), icon: "today" },
    { href: "/admin/students", label: t("nav.students"), icon: "students" },
    { href: "/admin/tests", label: t("nav.tests"), icon: "tests" },
    { href: "/admin/teachers", label: t("nav.teachers"), icon: "teachers" },
    { href: "/admin/payments", label: t("nav.payments"), icon: "payments" },
    { href: "/admin/payouts", label: t("nav.payouts"), icon: "payouts" },
    { href: "/admin/messages", label: t("nav.messages"), icon: "messages" },
    { href: "/admin/reports", label: t("nav.reports"), icon: "reports" },
    { href: "/admin/kpis", label: t("nav.kpis"), icon: "kpis" },
    { href: "/admin/settings", label: t("nav.settings"), icon: "settings" },
    { href: "/admin/audit", label: t("nav.audit"), icon: "audit" },
  ];
}
