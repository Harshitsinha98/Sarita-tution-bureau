import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { RequestForm, type Choice } from "@/components/request/RequestForm";
import { getPathname } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { getCurrentProfile } from "@/lib/auth/session";
import { getSupportWhatsApp, whatsappLink } from "@/lib/config";
import { formatPaise } from "@/lib/money";
import { requestPrefill } from "@/lib/request-prefill";
import { getPublicCatalog, label, localityLabel } from "@/lib/settings";
import { SLOTS } from "@/lib/validation/request";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ class?: string | string[]; mode?: string | string[] }>;
};

export const dynamic = "force-dynamic";

export default async function RequestPage({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("request");
  const [catalog, profile] = await Promise.all([getPublicCatalog(), getCurrentProfile()]);

  const money = (p: number) => formatPaise(p, locale);
  const prefill = requestPrefill(catalog.classes, await searchParams);
  const budgets: Choice[] = catalog.budgetBands.map((b) => ({
    code: b.code,
    label:
      b.max_paise === null
        ? t("band.above", { min: money(b.min_paise) })
        : b.min_paise === 0
          ? t("band.upto", { max: money(b.max_paise) })
          : t("band.range", { min: money(b.min_paise), max: money(b.max_paise) }),
  }));

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-lg px-4 py-8">
        <div className="rounded-[var(--radius-card)] bg-white p-5 ring-1 ring-line md:p-7">
          <RequestForm
            classes={catalog.classes.map((c) => ({ code: c.code, label: label(c, locale), modes: c.modes }))}
            boards={catalog.boards.map((c) => ({ code: c.code, label: label(c, locale) }))}
            subjects={catalog.subjects.map((c) => ({ code: c.code, label: label(c, locale) }))}
            budgets={budgets}
            localities={catalog.localities.map((l) => ({ code: l.id, label: localityLabel(l, locale) }))}
            slots={SLOTS.map((s) => ({ code: s, label: t(`slot.${s}`) }))}
            consentVersion={catalog.consentVersion}
            isLoggedInParent={profile?.role === "parent"}
            defaultParentName={profile?.role === "parent" ? (profile.fullName ?? "") : ""}
            whatsappHref={whatsappLink(getSupportWhatsApp(), t("whatsappPrefill"))}
            termsHref={getPathname({ href: "/terms", locale })}
            privacyHref={getPathname({ href: "/privacy", locale })}
            initialClass={prefill.classCode}
            initialMode={prefill.mode}
          />
        </div>
      </main>
    </>
  );
}
