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
  Sparkles,
  Video,
  Wallet,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { AnimatedBar } from "@/components/home/AnimatedBar";
import { AuroraBackground } from "@/components/home/AuroraBackground";
import { HomeHeader } from "@/components/home/HomeHeader";
import { HomeMotion } from "@/components/home/HomeMotion";
import { Parallax } from "@/components/home/Parallax";
import { Reveal } from "@/components/home/Reveal";
import { ScrollLine } from "@/components/home/ScrollLine";
import { AnimatedShinyText } from "@/components/magicui/animated-shiny-text";
import { BorderBeam } from "@/components/magicui/border-beam";
import { MagicCard } from "@/components/magicui/magic-card";
import { Marquee } from "@/components/magicui/marquee";
import { NumberTicker } from "@/components/magicui/number-ticker";
import { ShimmerLink } from "@/components/magicui/shimmer-link";
import { SiteFooter } from "@/components/SiteFooter";
import { buttonClasses } from "@/components/ui/button-styles";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { FEES_FROM_PAISE } from "@/lib/config";
import { formatPaise } from "@/lib/money";
import { getPublicCatalog } from "@/lib/settings";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ locale: string }> };

export const revalidate = 300;

/** Sample report numbers shown on the homepage (labelled "sample"). */
const SAMPLE = { baseline: 42, now: 68, attendance: 92, homework: 85 };

function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-wide uppercase",
        dark ? "glass-dark text-marigold-300" : "glass text-brand-700",
      )}
    >
      <Sparkles className="size-3.5" aria-hidden="true" />
      {children}
    </p>
  );
}

export default async function HomePage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const catalog = await getPublicCatalog();
  const days = catalog.guaranteeDays;
  const teacherPct = Math.round((100 - catalog.commissionPct) * 100) / 100;
  const months = catalog.resultGuaranteeMonths;
  const pts = catalog.resultGuaranteeMinPts;
  const numberLocale = locale === "hi" ? "hi-IN" : "en-IN";

  const points = [
    { icon: LifeBuoy, title: t("points.noMissTitle"), body: t("points.noMissBody"), wide: true },
    {
      icon: ClipboardCheck,
      title: t("points.neutralTitle"),
      body: t("points.neutralBody", { months, pts }),
      wide: true,
    },
    { icon: BadgeCheck, title: t("points.verifiedTitle"), body: t("points.verifiedBody") },
    { icon: Gift, title: t("points.demoTitle"), body: t("points.demoBody") },
    { icon: ShieldCheck, title: t("points.guaranteeTitle"), body: t("points.guaranteeBody", { days }) },
    { icon: ChartNoAxesCombined, title: t("points.reportTitle"), body: t("points.reportBody") },
    {
      icon: HandCoins,
      title: t("points.splitTitle", { pct: teacherPct }),
      body: t("points.splitBody"),
      wide: true,
    },
    { icon: Wallet, title: t("points.payHeldTitle"), body: t("points.payHeldBody"), wide: true },
  ];
  const stats = [
    { value: teacherPct, suffix: "%", label: t("stats.teacherShare") },
    { value: days, suffix: "", label: t("stats.refundDays") },
    { value: 1, suffix: "", label: t("stats.formMinutes") },
    { value: 24, suffix: "", label: t("stats.contactHours") },
  ];
  const modes = [
    {
      icon: House,
      title: t("modes.homeTitle"),
      body: t("modes.homeBody"),
      tag: t("modes.homeTag"),
      beam: ["#ff8a1f", "#6e5cfa"],
    },
    {
      icon: Video,
      title: t("modes.onlineTitle"),
      body: t("modes.onlineBody"),
      tag: t("modes.onlineTag"),
      beam: ["#38bdf8", "#6e5cfa"],
    },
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
    {
      label: t("reportAttendance"),
      value: SAMPLE.attendance,
      tone: "bg-linear-to-r from-emerald-400 to-success",
    },
    {
      label: t("reportHomework"),
      value: SAMPLE.homework,
      tone: "bg-linear-to-r from-brand-400 to-brand-600",
    },
  ];
  const chatLines = t("updateSample").split("\n");

  return (
    <HomeMotion>
      <div className="relative">
        <HomeHeader />
        <main>
          {/* Hero */}
          <section className="relative -mt-[76px] overflow-hidden pt-[76px]">
            <AuroraBackground />
            <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 md:grid-cols-[1.1fr_0.9fr] md:pt-20 md:pb-24">
              <div>
                <p className="glass inline-flex animate-rise items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold text-brand-800">
                  <span className="relative flex size-2.5" aria-hidden="true">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-success/60 motion-reduce:hidden" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-success" />
                  </span>
                  <AnimatedShinyText className="text-brand-800/80">{t("badge")}</AnimatedShinyText>
                </p>
                <h1 className="mt-6 max-w-2xl animate-rise text-[2.15rem] leading-[1.35] font-extrabold tracking-tight [animation-delay:80ms] md:text-6xl md:leading-[1.25]">
                  {t("titleLine1")}{" "}
                  <span className="animate-gradient-pan bg-linear-to-r from-brand-600 via-marigold-500 to-brand-600 bg-[length:200%_auto] bg-clip-text text-transparent motion-reduce:animate-none">
                    {t("titleLine2")}
                  </span>
                </h1>
                <p className="mt-5 max-w-xl animate-rise text-lg text-muted [animation-delay:160ms] md:text-xl">
                  {t("subtitle", { days })}
                </p>
                <div className="mt-8 flex animate-rise flex-col gap-3 [animation-delay:240ms] sm:flex-row sm:items-center">
                  <ShimmerLink href="/request" className="w-full sm:w-auto">
                    {t("ctaPrimary")}
                    <ArrowRight
                      className="size-5 transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </ShimmerLink>
                  <Link
                    href="/login"
                    className={buttonClasses({
                      variant: "ghost",
                      size: "md",
                      className: "glass text-brand-800",
                    })}
                  >
                    {t("ctaSecondary")}
                  </Link>
                </div>
                <p className="mt-5 animate-rise text-sm font-semibold text-muted [animation-delay:320ms]">
                  {t("priceFrom", { amount: formatPaise(FEES_FROM_PAISE, locale) })}
                </p>
              </div>

              {/* Floating glass cards */}
              <Parallax offset={40} className="relative mx-auto w-full max-w-md sm:mb-14">
                <div className="relative animate-rise [animation-delay:200ms]">
                  <div className="glass relative overflow-hidden rounded-3xl p-5">
                    <BorderBeam size={140} duration={9} />
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">{t("reportChild")}</p>
                      <span className="rounded-full bg-marigold-50/90 px-2.5 py-0.5 text-xs font-semibold text-marigold-600">
                        {t("reportSampleLabel")}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted">{t("heroCard.progress")}</p>
                    <div className="mt-4 flex items-end gap-5">
                      <div>
                        <p className="text-sm text-muted">{t("reportBaseline")}</p>
                        <p className="text-4xl font-extrabold text-muted">{SAMPLE.baseline}%</p>
                      </div>
                      <ArrowRight className="mb-3 size-6 text-marigold-500" aria-hidden="true" />
                      <div>
                        <p className="text-sm text-muted">{t("reportNow")}</p>
                        <p className="text-4xl font-extrabold text-success">
                          <NumberTicker
                            value={SAMPLE.now}
                            startValue={SAMPLE.baseline}
                            delay={0.6}
                            locale={numberLocale}
                          />
                          %
                        </p>
                      </div>
                      <span className="mb-2 ml-auto rounded-full bg-success/10 px-2.5 py-1 text-xs font-bold text-success">
                        {t("heroCard.points", { pts: SAMPLE.now - SAMPLE.baseline })}
                      </span>
                    </div>
                    <div className="mt-5 space-y-3">
                      {bars.map((bar, index) => (
                        <div key={bar.label}>
                          <div className="flex justify-between text-sm">
                            <span>{bar.label}</span>
                            <span className="font-semibold">{bar.value}%</span>
                          </div>
                          <AnimatedBar value={bar.value} className={bar.tone} delay={0.4 + index * 0.15} />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="glass absolute -bottom-16 -left-3 hidden max-w-[15.5rem] sm:block animate-float rounded-2xl rounded-bl-sm px-4 py-3 motion-reduce:animate-none sm:-left-10">
                    <p className="text-[13px] leading-snug font-medium">{chatLines[0]}</p>
                    <p className="mt-0.5 text-[13px] leading-snug text-muted">{chatLines[1]}</p>
                    <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-muted">
                      {t("updateTime")} <CheckCheck className="size-3.5 text-sky-500" aria-hidden="true" />
                    </p>
                  </div>

                  <div className="glass absolute -top-6 -right-2 flex animate-float items-center gap-2.5 rounded-2xl px-3.5 py-2.5 [animation-delay:-3s] motion-reduce:animate-none sm:-right-8">
                    <span className="inline-flex size-9 items-center justify-center rounded-xl bg-linear-to-br from-emerald-400 to-success text-white shadow-lg shadow-success/30">
                      <BadgeCheck className="size-5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm leading-tight font-bold">{t("heroCard.verified")}</span>
                      <span className="block text-xs text-muted">{t("heroCard.verifiedBody")}</span>
                    </span>
                  </div>
                </div>
              </Parallax>
            </div>

            {/* Trust marquee */}
            <div className="relative border-y border-white/60 bg-white/40 py-2 backdrop-blur-sm">
              <Marquee pauseOnHover repeat={3} className="[--duration:45s] [--gap:2.5rem]">
                {points.map(({ icon: Icon, title }) => (
                  <span
                    key={title}
                    className="inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap text-ink/70"
                  >
                    <Icon className="size-4 text-brand-500" aria-hidden="true" />
                    {title}
                  </span>
                ))}
              </Marquee>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-linear-to-r from-canvas to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-linear-to-l from-canvas to-transparent"
              />
            </div>
          </section>

          {/* Stats */}
          <section aria-label={t("stats.label")} className="mx-auto max-w-6xl px-4 pt-14">
            <Reveal className="glass grid grid-cols-2 gap-y-6 rounded-3xl px-4 py-7 md:grid-cols-4">
              {stats.map((stat, index) => (
                <div
                  key={stat.label}
                  className={cn("px-3 text-center", index > 0 && "md:border-l md:border-brand-100")}
                >
                  <p className="bg-linear-to-br from-brand-600 to-brand-900 bg-clip-text text-4xl font-extrabold text-transparent md:text-5xl">
                    <NumberTicker value={stat.value} locale={numberLocale} delay={index * 0.1} />
                    {stat.suffix}
                  </p>
                  <p className="mt-1 text-sm font-medium text-muted">{stat.label}</p>
                </div>
              ))}
            </Reveal>
          </section>

          {/* Why: bento grid */}
          <section className="relative mx-auto max-w-6xl px-4 pt-20" aria-labelledby="why-title">
            <Reveal className="max-w-2xl">
              <Eyebrow>{t("whyEyebrow")}</Eyebrow>
              <h2 id="why-title" className="mt-4 text-3xl font-extrabold tracking-tight md:text-4xl">
                {t("whyTitle")}
              </h2>
              <p className="mt-3 text-lg text-muted">{t("whyBody")}</p>
            </Reveal>
            <ul className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
              {points.map(({ icon: Icon, title, body, wide }, index) => (
                <Reveal as="li" key={title} delay={(index % 4) * 0.06} className={cn(wide && "col-span-2")}>
                  <MagicCard className={cn("h-full rounded-3xl p-5", wide && "md:p-6")}>
                    <span
                      className={cn(
                        "inline-flex size-11 items-center justify-center rounded-2xl text-white shadow-lg",
                        index < 2
                          ? "bg-linear-to-br from-marigold-500 to-marigold-600 shadow-marigold-500/30"
                          : "bg-linear-to-br from-brand-500 to-brand-700 shadow-brand-600/30",
                      )}
                    >
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <p className={cn("mt-4 font-bold", wide && "text-lg")}>{title}</p>
                    <p className="mt-1 text-sm text-muted">{body}</p>
                  </MagicCard>
                </Reveal>
              ))}
            </ul>
          </section>

          {/* Home or online */}
          <section
            id="modes"
            className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-20"
            aria-labelledby="modes-title"
          >
            <Reveal className="max-w-2xl">
              <Eyebrow>{t("modesEyebrow")}</Eyebrow>
              <h2 id="modes-title" className="mt-4 text-3xl font-extrabold tracking-tight md:text-4xl">
                {t("modes.title")}
              </h2>
              <p className="mt-3 text-lg text-muted">{t("modes.body")}</p>
            </Reveal>
            <ul className="mt-8 grid gap-4 md:grid-cols-2">
              {modes.map(({ icon: Icon, title, body, tag, beam }, index) => (
                <Reveal as="li" key={title} delay={index * 0.1}>
                  <div className="glass relative h-full overflow-hidden rounded-3xl p-6 transition-transform duration-300 hover:-translate-y-1">
                    <BorderBeam
                      size={160}
                      duration={10}
                      delay={index * 4}
                      colorFrom={beam[0]}
                      colorTo={beam[1]}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-marigold-50 to-white text-marigold-600 ring-1 ring-marigold-100">
                        <Icon className="size-6" aria-hidden="true" />
                      </span>
                      <span className="rounded-full bg-brand-600/10 px-3 py-1 text-xs font-bold text-brand-700">
                        {tag}
                      </span>
                    </div>
                    <p className="mt-4 text-xl font-bold">{title}</p>
                    <p className="mt-2 text-muted">{body}</p>
                  </div>
                </Reveal>
              ))}
            </ul>
          </section>

          {/* Steps */}
          <section
            id="how"
            className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-20"
            aria-labelledby="steps-title"
          >
            <Reveal className="max-w-2xl">
              <Eyebrow>{t("stepsEyebrow")}</Eyebrow>
              <h2 id="steps-title" className="mt-4 text-3xl font-extrabold tracking-tight md:text-4xl">
                {t("stepsTitle")}
              </h2>
            </Reveal>
            <div className="relative mt-10">
              <ScrollLine />
              <ol className="relative grid gap-5 md:grid-cols-3 md:gap-6">
                {steps.map((step, index) => (
                  <Reveal
                    as="li"
                    key={step.title}
                    delay={index * 0.12}
                    className="flex gap-4 md:flex-col md:items-center md:text-center"
                  >
                    <span className="relative flex size-[3.25rem] shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-brand-500 to-brand-800 text-lg font-extrabold text-white shadow-xl shadow-brand-600/30 ring-4 ring-canvas">
                      {index + 1}
                    </span>
                    <div className="glass flex-1 rounded-3xl p-4 md:w-full md:p-5">
                      <p className="font-bold">{step.title}</p>
                      <p className="mt-1 text-sm text-muted">{step.body}</p>
                    </div>
                  </Reveal>
                ))}
              </ol>
            </div>
          </section>

          {/* Proof: WhatsApp update + report card */}
          <section className="relative mx-auto max-w-6xl px-4 pt-20" aria-labelledby="proof-title">
            <Reveal className="max-w-2xl">
              <Eyebrow>{t("proofEyebrow")}</Eyebrow>
              <h2 id="proof-title" className="mt-4 text-3xl font-extrabold tracking-tight md:text-4xl">
                {t("updateTitle")}
              </h2>
              <p className="mt-3 text-lg text-muted">{t("updateBody")}</p>
            </Reveal>
            <div className="mt-8 grid gap-5 md:grid-cols-2">
              <Reveal>
                <div className="relative h-full overflow-hidden rounded-3xl bg-[#e9e1d6] p-5 ring-1 ring-black/5">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 opacity-40 [background-image:radial-gradient(rgb(0_0_0/0.08)_1px,transparent_1px)] [background-size:14px_14px]"
                  />
                  <ul className="relative ml-auto max-w-[20rem] space-y-1.5">
                    {chatLines.map((line, index) => (
                      <Reveal as="li" key={line} delay={0.15 + index * 0.18} y={10}>
                        <p
                          className={cn(
                            "w-fit rounded-2xl bg-[#d9fdd3] px-3.5 py-2 text-[15px] shadow-sm",
                            index === 0 && "rounded-tr-sm",
                            "ml-auto",
                          )}
                        >
                          {line}
                        </p>
                      </Reveal>
                    ))}
                  </ul>
                  <p className="relative mt-2 flex items-center justify-end gap-1 text-xs text-muted">
                    {t("updateTime")} <CheckCheck className="size-4 text-sky-500" aria-hidden="true" />
                  </p>
                </div>
              </Reveal>
              <Reveal delay={0.1}>
                <div className="glass relative h-full overflow-hidden rounded-3xl p-6">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-brand-700">{t("reportSampleTitle")}</p>
                      <p className="mt-0.5 font-bold">{t("reportChild")}</p>
                    </div>
                    <span className="rounded-full bg-marigold-50 px-2.5 py-0.5 text-xs font-semibold text-marigold-600">
                      {t("reportSampleLabel")}
                    </span>
                  </div>
                  <div className="mt-5 flex items-end gap-6">
                    <div>
                      <p className="text-sm text-muted">{t("reportBaseline")}</p>
                      <p className="text-4xl font-extrabold text-muted">{SAMPLE.baseline}%</p>
                    </div>
                    <ArrowRight className="mb-3 size-6 text-marigold-500" aria-hidden="true" />
                    <div>
                      <p className="text-sm text-muted">{t("reportNow")}</p>
                      <p className="text-4xl font-extrabold text-success">
                        <NumberTicker value={SAMPLE.now} startValue={SAMPLE.baseline} locale={numberLocale} />
                        %
                      </p>
                    </div>
                  </div>
                  <div className="mt-6 space-y-4">
                    {bars.map((bar, index) => (
                      <div key={bar.label}>
                        <div className="flex justify-between text-sm">
                          <span>{bar.label}</span>
                          <span className="font-semibold">{bar.value}%</span>
                        </div>
                        <AnimatedBar value={bar.value} className={bar.tone} delay={index * 0.15} />
                      </div>
                    ))}
                  </div>
                  <p className="mt-5 text-sm text-muted">{t("reportSampleBody")}</p>
                </div>
              </Reveal>
            </div>
          </section>

          {/* FAQ */}
          <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-4 pt-20" aria-labelledby="faq-title">
            <Reveal className="text-center">
              <Eyebrow>{t("faqEyebrow")}</Eyebrow>
              <h2 id="faq-title" className="mt-4 text-3xl font-extrabold tracking-tight md:text-4xl">
                {t("faqTitle")}
              </h2>
            </Reveal>
            <div className="mt-8 space-y-3">
              {faqs.map((faq, index) => (
                <Reveal key={faq.q} delay={Math.min(index, 4) * 0.04} y={12}>
                  <details className="group glass rounded-2xl transition-shadow open:shadow-xl open:shadow-brand-600/10">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 font-semibold [&::-webkit-details-marker]:hidden">
                      {faq.q}
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-600/10 text-brand-700 transition-transform duration-300 group-open:rotate-180">
                        <ChevronDown className="size-4" aria-hidden="true" />
                      </span>
                    </summary>
                    <p className="px-5 pb-5 text-muted">{faq.a}</p>
                  </details>
                </Reveal>
              ))}
            </div>
          </section>

          {/* Final CTA + teacher CTA */}
          <section className="px-4 pt-20 pb-16">
            <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-linear-to-br from-night-900 via-brand-900 to-night-950 p-6 text-white md:p-12">
              <AuroraBackground tone="dark" />
              <div className="relative grid gap-6 md:grid-cols-[1.6fr_1fr] md:items-center">
                <Reveal>
                  <h2 className="text-3xl font-extrabold tracking-tight md:text-5xl">{t("finalTitle")}</h2>
                  <p className="mt-3 text-lg text-white/75">{t("finalBody")}</p>
                  <ShimmerLink
                    href="/request"
                    className="mt-7 w-full sm:w-auto"
                    background="linear-gradient(135deg, #ff9d3d 0%, #ff8a1f 45%, #ea6f00 100%)"
                    shimmerColor="#ffffff"
                  >
                    {t("ctaPrimary")}
                    <ArrowRight
                      className="size-5 transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </ShimmerLink>
                </Reveal>
                <Reveal delay={0.12}>
                  <div className="glass-dark rounded-3xl p-6">
                    <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-marigold-500/20 text-marigold-300">
                      <GraduationCap className="size-6" aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 text-lg font-bold">{t("teacherTitle")}</h2>
                    <p className="mt-1 text-sm text-white/70">{t("teacherBody", { pct: teacherPct })}</p>
                    <Link
                      href="/teach"
                      className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-1 font-semibold text-marigold-300 hover:text-marigold-100"
                    >
                      {t("teacherCta")}
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </Reveal>
              </div>
            </div>
          </section>
        </main>
        <SiteFooter />

        {/* Always-visible CTA on phones */}
        <div className="fixed inset-x-0 bottom-0 z-40 p-3 md:hidden">
          <div className="glass rounded-2xl p-2">
            <Link href="/request" className={buttonClasses({ full: true })}>
              {t("ctaPrimary")}
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </HomeMotion>
  );
}
