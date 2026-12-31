import type { AdminNavGroup } from "@/components/admin/AdminChrome";

type T = (key: string) => string;
export type NavBadges = {
  alerts: number;
  requests: number;
  messages: number;
  teachers: number;
  payouts: number;
};

/** Admin sections, grouped for the console sidebar. Each one has a page under app/[locale]/admin/(protected). */
export function adminNavGroups(t: T, b: NavBadges): AdminNavGroup[] {
  return [
    {
      label: t("console.groups.overview"),
      items: [
        { href: "/admin", label: t("nav.home"), icon: "home" },
        { href: "/admin/alerts", label: t("nav.alerts"), icon: "alerts", badge: b.alerts, tone: "danger" },
        { href: "/admin/today", label: t("nav.today"), icon: "today" },
      ],
    },
    {
      label: t("console.groups.pipeline"),
      items: [
        {
          href: "/admin/requests",
          label: t("nav.requests"),
          icon: "requests",
          badge: b.requests,
          tone: "danger",
        },
        { href: "/admin/students", label: t("nav.students"), icon: "students" },
        { href: "/admin/teachers", label: t("nav.teachers"), icon: "teachers", badge: b.teachers },
        { href: "/admin/tests", label: t("nav.tests"), icon: "tests" },
      ],
    },
    {
      label: t("console.groups.money"),
      items: [
        { href: "/admin/payments", label: t("nav.payments"), icon: "payments" },
        { href: "/admin/payouts", label: t("nav.payouts"), icon: "payouts", badge: b.payouts },
        { href: "/admin/kpis", label: t("nav.kpis"), icon: "kpis" },
      ],
    },
    {
      label: t("console.groups.comms"),
      items: [
        {
          href: "/admin/messages",
          label: t("nav.messages"),
          icon: "messages",
          badge: b.messages,
          tone: "danger",
        },
        { href: "/admin/reports", label: t("nav.reports"), icon: "reports" },
      ],
    },
    {
      label: t("console.groups.system"),
      items: [
        { href: "/admin/settings", label: t("nav.settings"), icon: "settings" },
        { href: "/admin/audit", label: t("nav.audit"), icon: "audit" },
      ],
    },
  ];
}
