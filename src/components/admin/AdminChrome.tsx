"use client";

import {
  Banknote,
  BarChart3,
  Bell,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { LogoMark } from "@/components/brand/LogoMark";
import { HomeMotion } from "@/components/home/HomeMotion";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { AiCopilot } from "./AiCopilot";
import { CommandPalette } from "./CommandPalette";

export const ADMIN_ICONS = {
  home: LayoutDashboard,
  alerts: Bell,
  today: CalendarCheck,
  requests: ClipboardList,
  students: Users,
  teachers: GraduationCap,
  tests: ClipboardCheck,
  payments: Wallet,
  payouts: Banknote,
  kpis: BarChart3,
  messages: MessageSquare,
  reports: FileText,
  settings: Settings,
  audit: ScrollText,
} satisfies Record<string, LucideIcon>;

export type AdminNavItem = {
  href: string;
  label: string;
  icon: keyof typeof ADMIN_ICONS;
  badge?: number;
  tone?: "danger" | "neutral";
};
export type AdminNavGroup = { label: string; items: AdminNavItem[] };

/** Events other admin components use to open the AI panel (optionally with a question). */
export const AI_OPEN_EVENT = "sarita-ai:open";
export function openSaritaAi(prompt?: string) {
  window.dispatchEvent(new CustomEvent(AI_OPEN_EVENT, { detail: { prompt } }));
}

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Admin console frame: glass sidebar (drawer on phones), sticky top bar with search and
 * Sarita AI, a command palette (Ctrl/⌘ K, or "/") and the AI co-pilot (Ctrl/⌘ J).
 */
export function AdminChrome({
  groups,
  user,
  aiConfigured,
  logoutAction,
  locale,
  children,
}: {
  groups: AdminNavGroup[];
  user: { name: string; role: string };
  aiConfigured: boolean;
  logoutAction: string;
  locale: string;
  children: ReactNode;
}) {
  const t = useTranslations("admin.console");
  const tc = useTranslations("common");
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [ai, setAi] = useState<{ open: boolean; prompt?: string; nonce: number }>({ open: false, nonce: 0 });

  const openAi = useCallback(
    (prompt?: string) => setAi((s) => ({ open: true, prompt, nonce: s.nonce + 1 })),
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((v) => !v);
      } else if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setAi((s) => ({ ...s, open: !s.open }));
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        setPalette(true);
      }
    };
    const onOpen = (e: Event) => openAi((e as CustomEvent<{ prompt?: string }>).detail?.prompt);
    window.addEventListener("keydown", onKey);
    window.addEventListener(AI_OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(AI_OPEN_EVENT, onOpen);
    };
  }, [openAi]);

  const sidebar = (
    <div className="flex h-full flex-col">
      <Link href="/admin" className="flex h-16 shrink-0 items-center gap-2.5 px-5">
        <LogoMark className="size-8" />
        <span className="min-w-0">
          <span className="block truncate text-[14px] leading-tight font-semibold text-navy">
            {tc("brandShort")}
          </span>
          <span className="block text-[11px] font-medium text-navy/45">Console</span>
        </span>
      </Link>
      <nav className="flex-1 overflow-y-auto px-3 pb-4 [scrollbar-width:thin]" aria-label={t("menu")}>
        {groups.map((group) => (
          <div key={group.label} className="mt-4 first:mt-1">
            <p className="px-3 pb-1.5 text-[11px] font-semibold text-navy/40 uppercase [&:lang(en)]:tracking-[0.12em]">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ADMIN_ICONS[item.icon];
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setDrawer(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition-colors duration-150",
                        active ? "text-navy" : "text-navy/60 hover:bg-white/60 hover:text-navy",
                      )}
                    >
                      {active && (
                        <m.span
                          layoutId="admin-nav-active"
                          className="absolute inset-0 rounded-xl bg-white shadow-[0_6px_16px_-10px_rgb(16_20_38/0.35)] ring-1 ring-navy/[0.06]"
                          transition={{ type: "spring", stiffness: 420, damping: 36 }}
                        />
                      )}
                      <Icon
                        className={cn("relative size-[18px] shrink-0", active ? "text-saffron-ink" : "")}
                        aria-hidden="true"
                      />
                      <span className="relative flex-1 truncate">{item.label}</span>
                      {item.badge ? (
                        <span
                          className={cn(
                            "relative min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold tabular-nums",
                            item.tone === "danger" ? "bg-saffron text-white" : "bg-navy/[0.08] text-navy/70",
                          )}
                        >
                          {item.badge > 99 ? "99+" : item.badge}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-navy/[0.07] p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy text-[12px] font-semibold text-white"
          >
            {user.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((p) => p[0])
              .join("")
              .toUpperCase() || "A"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-navy">{user.name}</span>
            <span className="block text-[11px] text-navy/50">{user.role}</span>
          </span>
          <form action={logoutAction} method="post">
            <input type="hidden" name="locale" value={locale} />
            <button
              type="submit"
              aria-label={tc("logout")}
              title={tc("logout")}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-navy/55 transition-colors hover:bg-white hover:text-navy"
            >
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <HomeMotion>
      <div className="admin-console relative min-h-dvh bg-paper text-navy">
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-64 -left-40 size-[46rem] rounded-full bg-[radial-gradient(closest-side,var(--color-lavender),transparent)]" />
          <div className="absolute top-1/3 -right-64 size-[40rem] rounded-full bg-[radial-gradient(closest-side,rgb(242_106_33/0.07),transparent)]" />
          <div className="absolute inset-0 bg-grain" />
        </div>

        {/* Desktop sidebar */}
        <aside className="glass fixed inset-y-3 left-3 z-30 hidden w-64 rounded-[1.375rem] lg:block">
          {sidebar}
        </aside>

        {/* Phone drawer */}
        <AnimatePresence>
          {drawer && (
            <>
              <m.div
                className="fixed inset-0 z-40 bg-navy/30 backdrop-blur-[2px] lg:hidden"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setDrawer(false)}
              />
              <m.aside
                className="glass-strong fixed inset-y-2 left-2 z-50 w-[17rem] rounded-[1.375rem] lg:hidden"
                initial={{ x: "-110%" }}
                animate={{ x: 0 }}
                exit={{ x: "-110%" }}
                transition={{ type: "spring", stiffness: 380, damping: 38 }}
              >
                <button
                  type="button"
                  onClick={() => setDrawer(false)}
                  aria-label={t("closeMenu")}
                  className="absolute top-3.5 right-3 inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-navy/60 hover:bg-white"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
                {sidebar}
              </m.aside>
            </>
          )}
        </AnimatePresence>

        <div className="relative lg:pl-[17.5rem]">
          <header className="sticky top-0 z-20 px-3 pt-3 lg:pr-3 lg:pl-0">
            <div className="glass flex h-14 items-center gap-2 rounded-2xl px-2.5 sm:px-3">
              <button
                type="button"
                onClick={() => setDrawer(true)}
                aria-label={t("menu")}
                className="inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-navy/70 hover:bg-white lg:hidden"
              >
                <Menu className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPalette(true)}
                className="group flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl bg-white/60 px-3 text-left text-sm text-navy/45 ring-1 ring-navy/[0.07] transition-colors hover:bg-white sm:max-w-md"
              >
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">{t("search")}</span>
                <kbd className="hidden rounded-md bg-navy/[0.06] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-navy/50 sm:inline">
                  Ctrl K
                </kbd>
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openAi()}
                  className="group relative inline-flex h-10 cursor-pointer items-center gap-2 overflow-hidden rounded-xl bg-navy px-3.5 text-sm font-semibold text-white shadow-[0_10px_22px_-12px_rgb(16_20_38/0.8)] transition-colors hover:bg-[#1b2140]"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 bg-[radial-gradient(120%_100%_at_0%_0%,rgb(242_106_33/0.35),transparent_55%)]"
                  />
                  <Sparkles className="relative size-4 text-saffron" aria-hidden="true" />
                  <span className="relative hidden sm:inline">{t("ai.title")}</span>
                  <kbd className="relative hidden rounded bg-white/15 px-1 font-sans text-[10px] md:inline">
                    Ctrl J
                  </kbd>
                </button>
                <LanguageToggle className="h-10 min-h-10 rounded-xl bg-white/60 px-3 ring-navy/10" />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[84rem] px-3 pt-5 pb-14 sm:px-5 lg:pr-3 lg:pl-2">
            {children}
          </main>
        </div>

        <CommandPalette
          open={palette}
          onClose={() => setPalette(false)}
          groups={groups}
          onAskAi={(prompt) => {
            setPalette(false);
            openAi(prompt);
          }}
        />
        <AiCopilot
          open={ai.open}
          prompt={ai.prompt}
          nonce={ai.nonce}
          configured={aiConfigured}
          onClose={() => setAi((s) => ({ ...s, open: false }))}
        />
      </div>
    </HomeMotion>
  );
}
