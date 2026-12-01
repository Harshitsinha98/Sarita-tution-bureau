import { MessageCircle } from "lucide-react";
import { toLocale } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { buttonClasses } from "@/components/ui/button-styles";
import { getSupportWhatsApp } from "@/lib/config";

type Props = { params: Promise<{ locale: string }> };

// Temporary until the request form ships in M2: routes parents to WhatsApp so no lead is lost.
export default async function RequestPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("request");
  const whatsapp = getSupportWhatsApp();
  const href = whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(t("whatsappPrefill"))}` : null;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md px-4 py-10">
        <div className="rounded-[var(--radius-card)] bg-white p-6 ring-1 ring-line">
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="mt-2 text-muted">{href ? t("body") : t("noContact")}</p>
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClasses({ full: true, className: "mt-6" })}>
              <MessageCircle className="size-5" aria-hidden="true" />
              {t("whatsappCta")}
            </a>
          )}
        </div>
      </main>
    </>
  );
}
