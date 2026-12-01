import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LogoMark } from "./brand/LogoMark";
import { LanguageToggle } from "./LanguageToggle";

/** Logged-in layout shared by parent, teacher and admin areas. */
export async function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const t = await getTranslations("common");
  const locale = await getLocale();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4">
          <Link href="/" className="flex min-h-11 items-center gap-2" aria-label={t("brand")}>
            <LogoMark className="size-8 shrink-0" />
            <span className="text-base font-bold">{title}</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <form action="/api/auth/signout" method="post">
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
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
