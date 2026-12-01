import type { NavItem } from "@/components/PanelNav";

type T = (key: `nav.${string}`) => string;

/** Admin sections in display order. Each one has a page under app/[locale]/admin/(protected). */
export function adminNav(t: T): NavItem[] {
  return [
    { href: "/admin", label: t("nav.home"), icon: "home" },
    { href: "/admin/requests", label: t("nav.requests"), icon: "requests" },
    { href: "/admin/teachers", label: t("nav.teachers"), icon: "teachers" },
    { href: "/admin/payments", label: t("nav.payments"), icon: "payments" },
    { href: "/admin/messages", label: t("nav.messages"), icon: "messages" },
  ];
}
