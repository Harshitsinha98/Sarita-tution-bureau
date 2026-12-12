"use client";

import {
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Home,
  MessageSquare,
  ScrollText,
  Settings,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ICONS = {
  home: Home,
  requests: ClipboardList,
  teachers: GraduationCap,
  today: CalendarCheck,
  students: Users,
  payments: Wallet,
  payouts: Banknote,
  alerts: Bell,
  messages: MessageSquare,
  reports: FileText,
  kpis: BarChart3,
  settings: Settings,
  audit: ScrollText,
  homework: BookOpen,
  tests: ClipboardCheck,
} satisfies Record<string, LucideIcon>;

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number };

/** Horizontal, scrollable tab bar used by every logged-in area (works on 360px screens). */
export function PanelNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="border-b border-line/70 bg-white" aria-label="Sections">
      <ul className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 [scrollbar-width:none]">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const root = item.href.split("/").filter(Boolean).length <= 1;
          const active = root ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-12 items-center gap-1.5 border-b-2 px-3 text-sm font-semibold whitespace-nowrap",
                  active ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {item.label}
                {item.badge ? (
                  <span className="rounded-full bg-danger px-1.5 text-xs font-bold text-white">{item.badge}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
