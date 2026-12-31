import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { LogoMark } from "@/components/brand/LogoMark";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Link } from "@/i18n/navigation";
import { MobileNav } from "./MobileNav";

/**
 * Homepage header: a full-width bar on warm paper (not a floating pill) with a hairline,
 * so it reads as the top edge of the same sheet as the hero. Other pages keep SiteHeader.
 */
export function HomeHeader() {
  const t = useTranslations();
  const links = [
    { href: "#trust", label: t("home.nav.why") },
    { href: "#fees", label: t("home.nav.fees") },
    { href: "#how", label: t("home.nav.how") },
    { href: "#faq", label: t("home.nav.faq") },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-navy/[0.07] bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[78rem] items-center gap-6 px-5 sm:px-8 lg:h-[4.5rem]">
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg">
          <LogoMark className="size-8" />
          <span className="text-[15px] leading-tight font-semibold tracking-tight text-navy">
            {t("common.brand")}
          </span>
        </Link>

        <nav
          aria-label={t("home.nav.menu")}
          className="hidden flex-1 items-center justify-center gap-8 lg:flex"
        >
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="relative py-2 text-[14px] font-medium text-navy/65 transition-colors duration-200 after:absolute after:inset-x-0 after:bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-saffron after:transition-transform after:duration-300 hover:text-navy hover:after:scale-x-100"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <Link
            href="/login"
            className="hidden min-h-10 items-center rounded-[10px] px-3 text-sm font-semibold text-navy/75 transition-colors hover:text-navy md:inline-flex"
          >
            {t("nav.login")}
          </Link>
          <LanguageToggle className="min-h-10 rounded-[10px] bg-transparent px-3 ring-navy/10 hover:bg-white" />
          <Link
            href="/request"
            className="group hidden min-h-10 items-center gap-2 rounded-[10px] bg-navy px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#1b2140] sm:inline-flex"
          >
            {t("home.ctaPrimary")}
            <ArrowRight
              className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
          <MobileNav
            links={links}
            loginLabel={t("nav.login")}
            ctaLabel={t("home.ctaPrimary")}
            openLabel={t("home.nav.open")}
            closeLabel={t("home.nav.close")}
          />
        </div>
      </div>
    </header>
  );
}
