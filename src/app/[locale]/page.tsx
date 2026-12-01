import { ArrowRight, BadgeCheck, ChartNoAxesCombined, Gift, ShieldCheck } from "lucide-react";
import { toLocale } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { buttonClasses } from "@/components/ui/button-styles";
import { Link } from "@/i18n/navigation";
import { DEFAULT_GUARANTEE_DAYS } from "@/lib/config";

type Props = { params: Promise<{ locale: string }> };

export default async function HomePage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const days = DEFAULT_GUARANTEE_DAYS;

  const points = [
    { icon: BadgeCheck, title: t("points.verifiedTitle"), body: t("points.verifiedBody") },
    { icon: Gift, title: t("points.demoTitle"), body: t("points.demoBody") },
    { icon: ShieldCheck, title: t("points.guaranteeTitle", { days }), body: t("points.guaranteeBody") },
    { icon: ChartNoAxesCombined, title: t("points.reportTitle"), body: t("points.reportBody") },
  ];
  const steps = [
    { title: t("steps.oneTitle"), body: t("steps.oneBody") },
    { title: t("steps.twoTitle"), body: t("steps.twoBody") },
    { title: t("steps.threeTitle"), body: t("steps.threeBody") },
  ];

  return (
    <>
      <SiteHeader />
      <main className="pb-28 md:pb-0">
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-brand-200/60 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-40 -left-28 size-72 rounded-full bg-marigold-100 blur-3xl"
          />
          <div className="relative mx-auto max-w-5xl px-4 pt-10 pb-12 md:pt-20 md:pb-20">
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-brand-800 ring-1 ring-brand-100">
              <span className="size-2 rounded-full bg-success" aria-hidden="true" />
              {t("badge")}
            </p>
            <h1 className="mt-5 max-w-2xl text-[2rem] font-extrabold tracking-tight md:text-5xl">
              {t("titleLine1")}{" "}
              <span className="bg-gradient-to-r from-brand-600 to-marigold-500 bg-clip-text text-transparent">
                {t("titleLine2")}
              </span>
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
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4" aria-labelledby="points-title">
          <h2 id="points-title" className="sr-only">
            {t("pointsTitle")}
          </h2>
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

        <section className="mx-auto max-w-5xl px-4 py-12" aria-labelledby="steps-title">
          <h2 id="steps-title" className="text-2xl font-bold">
            {t("stepsTitle")}
          </h2>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="flex gap-4 rounded-[var(--radius-card)] bg-white p-4 ring-1 ring-line">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-marigold-500 font-bold text-white">
                  {index + 1}
                </span>
                <div>
                  <p className="font-bold">{step.title}</p>
                  <p className="text-sm text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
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
