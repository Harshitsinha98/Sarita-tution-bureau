import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { getSupportWhatsApp, whatsappLink } from "@/lib/config";

export function SiteFooter() {
  const t = useTranslations();
  const links = [
    { href: "/teach", label: t("nav.teachWithUs") },
    { href: "/student/login", label: t("nav.studentLogin") },
    { href: "/terms", label: t("nav.terms") },
    { href: "/privacy", label: t("nav.privacy") },
    { href: "/refund-policy", label: t("nav.refund") },
  ] as const;
  const wa = getSupportWhatsApp();
  return (
    <footer className="border-t border-line/70 bg-white pt-8 pb-28 text-sm text-muted md:pb-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4">
        <a
          href={whatsappLink(wa)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-ink"
        >
          <MessageCircle className="size-5 text-success" aria-hidden="true" />
          {t("common.whatsappUs")} · +{wa.slice(0, 2)} {wa.slice(2, 7)} {wa.slice(7)}
        </a>
        <nav className="flex flex-wrap gap-x-5 gap-y-2">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="min-h-8 hover:text-ink">
              {link.label}
            </Link>
          ))}
        </nav>
        <p>{t("common.footer", { year: new Date().getFullYear() })}</p>
      </div>
    </footer>
  );
}
