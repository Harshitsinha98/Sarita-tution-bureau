import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LogoMark } from "./brand/LogoMark";
import { LanguageToggle } from "./LanguageToggle";
import { PanelNav, type NavItem } from "./PanelNav";

/** Logged-in layout shared by admin, teacher, parent and student areas. */
export async function AppShell({
  title,
  nav,
  logoutAction = "/api/auth/signout",
  children,
}: {
  title: string;
  nav?: NavItem[];
  logoutAction?: string;
  children: ReactNode;
}) {
  const t = await getTranslations("common");
  const locale = await getLocale();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4">
          <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2" aria-label={t("brand")}>
            <LogoMark className="size-8 shrink-0" />
            <span className="truncate text-base font-bold">{title}</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <form action={logoutAction} method="post">
              <input type="hidden" name="locale" value={locale} />
              <button
                type="submit"
                className="inline-flex size-11 items-center justify-center rounded-full text-muted ring-1 ring-line hover:bg-brand-50"
                aria-label={t("logout")}
                title={t("logout")}
              >
                <LogOut className="size-5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
        {nav && nav.length > 0 && <PanelNav items={nav} />}
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
