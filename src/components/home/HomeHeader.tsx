import { useTranslations } from "next-intl";
import { LogoMark } from "@/components/brand/LogoMark";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Link } from "@/i18n/navigation";

/** Floating glass navigation bar for the homepage. Other pages keep SiteHeader. */
export function HomeHeader() {
  const t = useTranslations();
  const links = [
    { href: "#how", label: t("home.nav.how") },
    { href: "#modes", label: t("home.nav.modes") },
    { href: "#faq", label: t("home.nav.faq") },
  ];
  return (
    <header className="sticky top-0 z-40 px-3 pt-3">
      <div className="glass mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 rounded-2xl px-3 sm:px-4">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-xl">
          <LogoMark className="size-9 shrink-0" />
          <span className="text-[15px] leading-tight font-bold tracking-tight">{t("common.brand")}</span>
        </Link>
        <nav aria-label={t("home.nav.menu")} className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-xl px-3 py-2 text-sm font-semibold text-ink/75 transition-colors hover:bg-white/70 hover:text-ink"
            >
              {link.label}
            </a>
          ))}
          <Link
            href="/teach"
            className="rounded-xl px-3 py-2 text-sm font-semibold text-ink/75 transition-colors hover:bg-white/70 hover:text-ink"
          >
            {t("nav.teachWithUs")}
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="hidden min-h-11 items-center rounded-full px-4 text-sm font-semibold text-brand-700 transition-colors hover:bg-white/70 sm:inline-flex"
          >
            {t("nav.login")}
          </Link>
          <LanguageToggle className="bg-white/70" />
        </div>
      </div>
    </header>
  );
}
