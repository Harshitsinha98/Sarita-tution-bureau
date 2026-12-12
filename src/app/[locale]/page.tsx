import {
  ArrowRight,
  BadgeCheck,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronDown,
  Gift,
  ClipboardCheck,
  GraduationCap,
  HandCoins,
  House,
  LifeBuoy,
  ShieldCheck,
  Video,
  Wallet,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { buttonClasses } from "@/components/ui/button-styles";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { FEES_FROM_PAISE } from "@/lib/config";
import { formatPaise } from "@/lib/money";
import { getPublicCatalog } from "@/lib/settings";

type Props = { params: Promise<{ locale: string }> };

export const revalidate = 300;

export default async function HomePage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const catalog = await getPublicCatalog();
  const days = catalog.guaranteeDays;
  const teacherPct = Math.round((100 - catalog.commissionPct) * 100) / 100;
  const months = catalog.resultGuaranteeMonths;
  const pts = catalog.resultGuaranteeMinPts;

  const points = [
    { icon: BadgeCheck, title: t("points.verifiedTitle"), body: t("points.verifiedBody") },
    { icon: Gift, title: t("points.demoTitle"), body: t("points.demoBody") },
    { icon: LifeBuoy, title: t("points.noMissTitle"), body: t("points.noMissBody") },
    { icon: ShieldCheck, title: t("points.guaranteeTitle"), body: t("points.guaranteeBody", { days }) },
    { icon: ClipboardCheck, title: t("points.neutralTitle"), body: t("points.neutralBody", { months, pts }) },
    { icon: ChartNoAxesCombined, title: t("points.reportTitle"), body: t("points.reportBody") },
    { icon: HandCoins, title: t("points.splitTitle", { pct: teacherPct }), body: t("points.splitBody") },
    { icon: Wallet, title: t("points.payHeldTitle"), body: t("points.payHeldBody") },
  ];
  const modes = [
    { icon: House, title: t("modes.homeTitle"), body: t("modes.homeBody"), tag: t("modes.homeTag") },
    { icon: Video, title: t("modes.onlineTitle"), body: t("modes.onlineBody"), tag: t("modes.onlineTag") },
  ];
  const steps = [
    { title: t("steps.oneTitle"), body: t("steps.oneBody") },
    { title: t("steps.twoTitle"), body: t("steps.twoBody") },
    { title: t("steps.threeTitle"), body: t("steps.threeBody") },
  ];
  const faqs = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
    q: t(`faq.q${n}` as "faq.q1"),
    a: t(`faq.a${n}` as "faq.a1", { days, months, pts, pct: teacherPct }),
  }));
  const bars = [
    { label: t("reportAttendance"), value: 92, tone: "bg-success" },
    { label: t("reportHomework"), value: 85, tone: "bg-brand-500" },
  ];

  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-brand-200/60 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute top-40 -left-28 size-72 rounded-full bg-marigold-100 blur-3xl" />
          <div className="relative mx-auto max-w-5xl px-4 pt-10 pb-10 md:pt-20 md:pb-16">
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-brand-800 ring-1 ring-brand-100">
              <span className="size-2 rounded-full bg-success" aria-hidden="true" />
              {t("badge")}
            </p>
            <h1 className="mt-5 max-w-2xl text-[2rem] font-extrabold tracking-tight md:text-5xl">
              {t("titleLine1")}{" "}
              <span className="bg-gradient-to-r from-brand-600 to-marigold-500 bg-clip-text text-transparent">{t("titleLine2")}</span>
            </h1>
            <p className="mt-4 max-w-xl text-lg text-muted">{t("subtitle", { days })}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/request" className={buttonClasses({ full: true, className: "sm:w-auto" })}>
                {t("ctaPrimary")}
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link href="/login" className={buttonClasses({ variant: "ghost", size: "md" })}>
                {t("ctaSecondary")}
              </Link>
            </div>
            <p className="mt-4 text-sm font-semibold text-muted">{t("priceFrom", { amount: formatPaise(FEES_FROM_PAISE, locale) })}</p>
          </div>
        </section>

        {/* Trust points */}
        <section className="mx-auto max-w-5xl px-4">
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {points.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-[var(--radius-card)] bg-white p-4 ring-1 ring-line">
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <p className="mt-3 font-bold">{title}</p>
                <p className="mt-1 text-sm text-muted">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Home or online */}
        <section className="mx-auto max-w-5xl px-4 pt-14" aria-labelledby="modes-title">
          <h2 id="modes-title" className="text-2xl font-bold">
            {t("modes.title")}
          </h2>
          <p className="mt-2 text-muted">{t("modes.body")}</p>
          <ul className="mt-5 grid gap-3 md:grid-cols-2">
            {modes.map(({ icon: Icon, title, body, tag }) => (
              <li key={title} className="rounded-[var(--radius-card)] bg-white p-5 ring-1 ring-line">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex size-11 items-center justify-center rounded-xl bg-marigold-50 text-marigold-600">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                  <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">{tag}</span>
                </div>
                <p className="mt-3 text-lg font-bold">{title}</p>
                <p className="mt-1 text-sm text-muted">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Steps */}
        <section className="mx-auto max-w-5xl px-4 pt-14" aria-labelledby="steps-title">
          <h2 id="steps-title" className="text-2xl font-bold">
            {t("stepsTitle")}
          </h2>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="flex gap-4 rounded-[var(--radius-card)] bg-white p-4 ring-1 ring-line">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-marigold-500 font-bold text-white">{index + 1}</span>
                <div>
                  <p className="font-bold">{step.title}</p>
                  <p className="text-sm text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Proof: WhatsApp update + report card */}
        <section className="mx-auto grid max-w-5xl gap-6 px-4 pt-14 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">{t("updateTitle")}</h2>
            <p className="mt-2 text-muted">{t("updateBody")}</p>
            <div className="mt-5 rounded-[var(--radius-card)] bg-[#e7ddd3] p-4">
              <div className="ml-auto max-w-[19rem] rounded-2xl rounded-tr-sm bg-[#dcf8c6] px-4 py-3 shadow-sm">
                <p className="text-[15px] whitespace-pre-line">{t("updateSample")}</p>
                <p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted">
                  {t("updateTime")} <CheckCheck className="size-4 text-sky-500" aria-hidden="true" />
                </p>
              </div>
            </div>
          </div>
          <div>
            <h2 className="text-2xl font-bold">{t("reportSampleTitle")}</h2>
            <p className="mt-2 text-muted">{t("reportSampleBody")}</p>
            <div className="mt-5 rounded-[var(--radius-card)] bg-white p-5 ring-1 ring-line">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">{t("reportChild")}</p>
                <span className="rounded-full bg-marigold-50 px-2.5 py-0.5 text-xs font-semibold text-marigold-600">{t("reportSampleLabel")}</span>
              </div>
              <div className="mt-4 flex items-end gap-6">
                <div>
                  <p className="text-sm text-muted">{t("reportBaseline")}</p>
                  <p className="text-3xl font-extrabold text-muted">42%</p>
                </div>
                <ArrowRight className="mb-2 size-6 text-marigold-500" aria-hidden="true" />
                <div>
                  <p className="text-sm text-muted">{t("reportNow")}</p>
                  <p className="text-3xl font-extrabold text-success">68%</p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                {bars.map((bar) => (
                  <div key={bar.label}>
                    <div className="flex justify-between text-sm">
                      <span>{bar.label}</span>
                      <span className="font-semibold">{bar.value}%</span>
                    </div>
                    <div className="mt-1 h-2.5 rounded-full bg-canvas">
                      <div className={`h-2.5 rounded-full ${bar.tone}`} style={{ width: `${bar.value}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-3xl px-4 pt-14" aria-labelledby="faq-title">
          <h2 id="faq-title" className="text-2xl font-bold">
            {t("faqTitle")}
          </h2>
          <div className="mt-5 space-y-3">
            {faqs.map((faq) => (
              <details key={faq.q} className="group rounded-2xl bg-white ring-1 ring-line">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold">
                  {faq.q}
                  <ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="px-4 pb-4 text-muted">{faq.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA + teacher CTA */}
        <section className="mx-auto grid max-w-5xl gap-4 px-4 py-14 md:grid-cols-[2fr_1fr]">
          <div className="rounded-[var(--radius-card)] bg-gradient-to-br from-brand-600 to-brand-800 p-6 text-white">
            <h2 className="text-2xl font-bold">{t("finalTitle")}</h2>
            <p className="mt-2 text-white/80">{t("finalBody")}</p>
            <Link href="/request" className={buttonClasses({ variant: "secondary", className: "mt-5" })}>
              {t("ctaPrimary")}
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
          </div>
          <div className="rounded-[var(--radius-card)] bg-white p-6 ring-1 ring-line">
            <GraduationCap className="size-8 text-marigold-500" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-bold">{t("teacherTitle")}</h2>
            <p className="mt-1 text-sm text-muted">{t("teacherBody", { pct: teacherPct })}</p>
            <Link href="/teach" className={buttonClasses({ variant: "ghost", size: "md", className: "mt-3 -ml-3" })}>
              {t("teacherCta")} →
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />

      {/* Always-visible CTA on phones */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 p-3 backdrop-blur md:hidden">
        <Link href="/request" className={buttonClasses({ full: true })}>
          {t("ctaPrimary")}
          <ArrowRight className="size-5" aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}
