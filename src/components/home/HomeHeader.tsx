import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { LogoMark } from "@/components/brand/LogoMark";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Link } from "@/i18n/navigation";
import { inkButton } from "./styles";

/** Floating glass navigation for the homepage. Other pages keep SiteHeader. */
export function HomeHeader() {
  const t = useTranslations();
  const links = [
    { href: "#trust", label: t("home.nav.why") },
    { href: "#fees", label: t("home.nav.fees") },
    { href: "#how", label: t("home.nav.how") },
    { href: "#faq", label: t("home.nav.faq") },
  ];
  return (
    <header className="sticky top-0 z-40 px-3 pt-3">
      <div className="glass mx-auto flex h-[3.75rem] max-w-6xl items-center justify-between gap-3 rounded-full pr-2 pl-3 sm:pl-4">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-full">
          <LogoMark className="size-8 shrink-0" />
          <span className="text-[15px] leading-tight font-bold tracking-tight">{t("common.brand")}</span>
        </Link>
        <nav aria-label={t("home.nav.menu")} className="hidden items-center lg:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 text-sm font-medium text-ink/70 transition-colors hover:text-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <Link
            href="/login"
            className="hidden min-h-11 items-center rounded-full px-3.5 text-sm font-semibold text-ink/80 hover:text-ink sm:inline-flex"
          >
            {t("nav.login")}
          </Link>
          <LanguageToggle className="bg-white/60 ring-ink/10" />
          <Link href="/request" className={inkButton("hidden min-h-11 px-4 text-sm md:inline-flex")}>
            {t("home.ctaPrimary")}
            <ArrowRight
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </header>
  );
}
