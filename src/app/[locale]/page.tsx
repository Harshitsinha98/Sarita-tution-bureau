import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardCheck,
  Gift,
  GraduationCap,
  House,
  LifeBuoy,
  MapPin,
  MessageCircle,
  RefreshCw,
  School,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AnimatedBar } from "@/components/home/AnimatedBar";
import { Eyebrow } from "@/components/home/Eyebrow";
import { GhatSkyline } from "@/components/home/GhatSkyline";
import { HomeHeader } from "@/components/home/HomeHeader";
import { HomeMotion } from "@/components/home/HomeMotion";
import { ClassRecord } from "@/components/home/ClassRecord";
import { Reveal } from "@/components/home/Reveal";
import { StartWidget } from "@/components/home/StartWidget";
import { glassButton, inkButton } from "@/components/home/styles";
import { NumberTicker } from "@/components/magicui/number-ticker";
import { SiteFooter } from "@/components/SiteFooter";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { FEES_FROM_PAISE, getSupportWhatsApp, whatsappLink } from "@/lib/config";
import { formatPaise } from "@/lib/money";
import { getPublicCatalog } from "@/lib/settings";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ locale: string }> };

export const revalidate = 300;

/** Sample report numbers on the homepage (always labelled "sample"). */
const SAMPLE = { baseline: 42, now: 68, attendance: 92, homework: 85 };

/** Dusk over the Ganga: the only strong colour on the page, kept behind glass. */
function Dusk({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <div className="absolute inset-0 bg-[radial-gradient(60%_55%_at_78%_18%,var(--color-dusk-peach)_0%,transparent_70%),radial-gradient(50%_50%_at_95%_70%,var(--color-dusk-rose)_0%,transparent_70%),radial-gradient(55%_60%_at_8%_30%,var(--color-dusk-lilac)_0%,transparent_72%),radial-gradient(60%_50%_at_30%_100%,var(--color-dusk-sky)_0%,transparent_75%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(rgb(16_18_43/0.06)_1px,transparent_1px)] [mask-image:linear-gradient(to_bottom,#000,transparent_85%)] bg-[size:22px_22px]" />
    </div>
  );
}

export default async function HomePage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const catalog = await getPublicCatalog();
  const days = catalog.guaranteeDays;
  const commission = catalog.commissionPct;
  const teacherPct = Math.round((100 - commission) * 100) / 100;
  const months = catalog.resultGuaranteeMonths;
  const pts = catalog.resultGuaranteeMinPts;
  const numberLocale = locale === "hi" ? "hi-IN" : "en-IN";
  const startClasses = catalog.classes.map((c) => ({ code: c.code, modes: c.modes }));
  const feeTeacher = Math.round((FEES_FROM_PAISE * teacherPct) / 100);
  const feeSarita = FEES_FROM_PAISE - feeTeacher;
  const wa = getSupportWhatsApp();

  const facts = [
    { icon: School, text: t("facts.classes") },
    { icon: BookOpen, text: t("facts.boards") },
    { icon: House, text: t("facts.modes") },
    { icon: MapPin, text: t("facts.city") },
  ];
  const rows = [1, 2, 3, 4, 5].map((n) => ({
    without: t(`problem.r${n}a` as "problem.r1a"),
    with: t(`problem.r${n}b` as "problem.r1b"),
  }));
  const trust = [
    { icon: BadgeCheck, title: t("points.verifiedTitle"), body: t("points.verifiedBody") },
    { icon: Gift, title: t("points.demoTitle"), body: t("points.demoBody") },
    { icon: LifeBuoy, title: t("points.noMissTitle"), body: t("points.noMissBody") },
    { icon: ShieldCheck, title: t("points.guaranteeTitle"), body: t("points.guaranteeBody", { days }) },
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

  return (
    <HomeMotion>
      <div className="relative bg-ivory">
        <HomeHeader />
        <main>
          {/* ───────── Hero: "Every class, on record" ───────── */}
          <section className="relative overflow-hidden bg-paper">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="absolute -top-56 -left-56 size-[44rem] rounded-full bg-[radial-gradient(closest-side,var(--color-lavender),transparent)]" />
              <div className="absolute top-40 -right-48 size-[34rem] rounded-full bg-[radial-gradient(closest-side,rgb(242_106_33/0.09),transparent)]" />
              <div className="absolute inset-0 bg-grain" />
            </div>

            <div className="relative mx-auto grid max-w-[78rem] grid-cols-1 gap-y-10 px-5 pt-10 pb-6 sm:px-8 sm:pt-14 lg:grid-cols-12 lg:gap-x-10 lg:pt-20">
              {/* Kicker and headline span the page; the record rises into the space beside lines 2 and 3 */}
              <div className="lg:col-span-12 lg:col-start-1 lg:row-start-1">
                <p className="flex animate-rise items-center gap-3 text-[13px] font-semibold tracking-[0.02em] text-navy/60">
                  <span aria-hidden="true" className="h-px w-8 bg-saffron" />
                  {t("hero.kicker")}
                </p>
                <h1
                  className={cn(
                    "mt-6 font-display text-navy",
                    locale === "en"
                      ? "text-[clamp(2.2rem,9.6vw,4.4rem)] leading-[0.98] lg:text-[5.2vw] xl:text-[5.75rem]"
                      : "text-[clamp(2.1rem,9vw,4.1rem)] leading-[1.16] lg:text-[4.7vw] xl:text-[5.25rem]",
                  )}
                >
                  <span className="block animate-rise" style={{ animationDelay: "60ms" }}>
                    {t("hero.line1")}
                  </span>
                  <span className="block animate-rise" style={{ animationDelay: "160ms" }}>
                    {t("hero.line2")}
                  </span>
                  <span
                    className="relative inline-block animate-rise text-saffron-ink"
                    style={{ animationDelay: "260ms" }}
                  >
                    {t("hero.line3")}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 300 14"
                      preserveAspectRatio="none"
                      className={cn(
                        "absolute left-[0.02em] h-[0.13em] w-[96%] overflow-visible text-saffron",
                        locale === "en" ? "-bottom-[0.08em]" : "-bottom-[0.02em]",
                      )}
                    >
                      <path
                        d="M2 9 C 60 3.5, 140 2, 298 6.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        pathLength={1}
                        strokeDasharray="1"
                        className="animate-draw"
                        style={{ animationDelay: "800ms" }}
                      />
                    </svg>
                  </span>
                </h1>
              </div>

              <div className="lg:col-span-6 lg:col-start-1 lg:row-start-2">
                <p
                  className="max-w-[34rem] animate-rise text-[1.0625rem] leading-relaxed text-navy/70 sm:text-lg"
                  style={{ animationDelay: "360ms" }}
                >
                  {t("subtitle", { days })}
                </p>
                <ul
                  className="mt-5 flex animate-rise flex-wrap gap-x-5 gap-y-2"
                  style={{ animationDelay: "430ms" }}
                >
                  {[
                    { icon: BadgeCheck, text: t("hero.proofVerified") },
                    { icon: ClipboardCheck, text: t("hero.proofRecord") },
                    { icon: RefreshCw, text: t("hero.proofChange") },
                  ].map(({ icon: Icon, text }) => (
                    <li
                      key={text}
                      className="inline-flex items-center gap-2 text-sm font-medium text-navy/80"
                    >
                      <Icon className="size-4 text-saffron-ink" aria-hidden="true" />
                      {text}
                    </li>
                  ))}
                </ul>
                <div className="mt-8 animate-rise" style={{ animationDelay: "500ms" }}>
                  <StartWidget classes={startClasses} />
                  <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-sm">
                    <span className="font-medium text-navy/70">
                      {t("priceFrom", { amount: formatPaise(FEES_FROM_PAISE, locale) })}
                    </span>
                    <span aria-hidden="true" className="hidden text-navy/25 sm:inline">
                      /
                    </span>
                    <Link
                      href="/login"
                      className="font-medium text-navy/55 underline-offset-4 hover:text-navy hover:underline"
                    >
                      {t("ctaSecondary")}
                    </Link>
                  </div>
                </div>
              </div>

              <div className="pt-4 relative z-10 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1 lg:mt-36 lg:pt-0 xl:mt-40">
                <ClassRecord />
              </div>
            </div>
            <GhatSkyline className="relative h-20 sm:h-28" />
          </section>

          {/* ───────── Facts ───────── */}
          <section aria-label={t("facts.label")} className="border-y border-ink/[0.07] bg-white/60">
            <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-y-4 px-4 py-6 md:grid-cols-4">
              {facts.map(({ icon: Icon, text }) => (
                <li
                  key={text}
                  className="flex items-center justify-center gap-2.5 text-sm font-semibold text-ink/75"
                >
                  <Icon className="size-4.5 text-marigold-600" aria-hidden="true" />
                  {text}
                </li>
              ))}
            </ul>
          </section>

          {/* ───────── Problem → solution ───────── */}
          <section className="mx-auto max-w-6xl px-4 pt-24 md:pt-32">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
              <Reveal>
                <Eyebrow>{t("problem.eyebrow")}</Eyebrow>
                <h2 className="mt-5 font-display text-[2rem] leading-[1.2] tracking-tight md:text-5xl md:leading-[1.15]">
                  {t("problem.title")}
                </h2>
              </Reveal>
              <Reveal delay={0.1}>
                <div className="overflow-hidden rounded-[1.75rem] bg-white shadow-[0_30px_80px_-50px_rgb(16_18_43/0.45)] ring-1 ring-ink/[0.07]">
                  <div className="grid grid-cols-2 border-b border-ink/[0.07] text-xs font-bold tracking-wider uppercase">
                    <p className="px-5 py-3.5 text-ink/45">{t("problem.without")}</p>
                    <p className="bg-ink px-5 py-3.5 text-white">{t("problem.with")}</p>
                  </div>
                  <ul>
                    {rows.map((row, index) => (
                      <li
                        key={row.with}
                        className={cn("grid grid-cols-2", index > 0 && "border-t border-ink/[0.06]")}
                      >
                        <p className="flex items-start gap-2.5 px-5 py-4 text-sm text-ink/50">
                          <X className="mt-0.5 size-4 shrink-0 text-ink/30" aria-hidden="true" />
                          {row.without}
                        </p>
                        <p className="flex items-start gap-2.5 bg-ink/[0.025] px-5 py-4 text-sm font-semibold text-ink">
                          <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                          {row.with}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            </div>
          </section>

          {/* ───────── Trust ───────── */}
          <section
            id="trust"
            className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-24 md:pt-32"
            aria-labelledby="trust-title"
          >
            <Reveal className="max-w-2xl">
              <Eyebrow>{t("trust.eyebrow")}</Eyebrow>
              <h2
                id="trust-title"
                className="mt-5 font-display text-[2rem] leading-[1.2] tracking-tight md:text-5xl md:leading-[1.15]"
              >
                {t("trust.title")}
              </h2>
              <p className="mt-4 text-lg text-ink/65">{t("trust.body")}</p>
            </Reveal>

            <div className="mt-12 grid gap-4 lg:grid-cols-[1.05fr_1fr]">
              {/* Featured: neutral test + report card */}
              <Reveal>
                <div className="relative h-full overflow-hidden rounded-[1.75rem] p-6 md:p-8">
                  <Dusk />
                  <div className="relative">
                    <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-ink text-white">
                      <ClipboardCheck className="size-5" aria-hidden="true" />
                    </span>
                    <p className="mt-5 text-xl font-bold">{t("points.neutralTitle")}</p>
                    <p className="mt-2 max-w-md text-ink/70">{t("points.neutralBody", { months, pts })}</p>
                    <div className="glass-strong mt-7 rounded-3xl p-5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold">{t("reportChild")}</p>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-marigold-600 ring-1 ring-marigold-100">
                          {t("reportSampleLabel")}
                        </span>
                      </div>
                      <div className="mt-4 flex items-end gap-5">
                        <div>
                          <p className="text-sm text-muted">{t("reportBaseline")}</p>
                          <p className="font-display text-5xl text-ink/45">{SAMPLE.baseline}%</p>
                        </div>
                        <ArrowRight className="mb-3 size-5 text-marigold-500" aria-hidden="true" />
                        <div>
                          <p className="text-sm text-muted">{t("reportNow")}</p>
                          <p className="font-display text-5xl text-emerald-700">
                            <NumberTicker
                              value={SAMPLE.now}
                              startValue={SAMPLE.baseline}
                              locale={numberLocale}
                            />
                            %
                          </p>
                        </div>
                      </div>
                      <div className="mt-5 space-y-3">
                        {[
                          { label: t("reportAttendance"), value: SAMPLE.attendance, tone: "bg-emerald-500" },
                          { label: t("reportHomework"), value: SAMPLE.homework, tone: "bg-ink" },
                        ].map((bar, index) => (
                          <div key={bar.label}>
                            <div className="flex justify-between text-sm">
                              <span>{bar.label}</span>
                              <span className="font-semibold">{bar.value}%</span>
                            </div>
                            <AnimatedBar value={bar.value} className={bar.tone} delay={index * 0.15} />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </Reveal>

              <ul className="grid gap-4 sm:grid-cols-2">
                {trust.map(({ icon: Icon, title, body }, index) => (
                  <Reveal as="li" key={title} delay={0.05 + index * 0.06}>
                    <div className="group h-full rounded-[1.75rem] bg-white p-6 ring-1 ring-ink/[0.07] transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_30px_60px_-40px_rgb(16_18_43/0.5)]">
                      <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-ivory text-ink ring-1 ring-ink/[0.08] transition-colors group-hover:bg-ink group-hover:text-white">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <p className="mt-5 font-bold">{title}</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-ink/60">{body}</p>
                    </div>
                  </Reveal>
                ))}
              </ul>
            </div>
          </section>

          {/* ───────── Fees + modes ───────── */}
          <section
            id="fees"
            className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-24 md:pt-32"
            aria-labelledby="fees-title"
          >
            <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-end">
              <Reveal>
                <Eyebrow>{t("money.eyebrow")}</Eyebrow>
                <h2
                  id="fees-title"
                  className="mt-5 font-display text-[2rem] leading-[1.2] tracking-tight md:text-5xl md:leading-[1.15]"
                >
                  {t("money.title")}
                </h2>
              </Reveal>
              <Reveal delay={0.08}>
                <p className="text-lg text-ink/65 lg:pb-2">
                  {t("points.splitBody")} {t("points.payHeldBody")}
                </p>
              </Reveal>
            </div>

            <div className="mt-12 grid gap-4 lg:grid-cols-3">
              <Reveal className="lg:col-span-1">
                <div className="flex h-full flex-col rounded-[1.75rem] bg-ink p-7 text-white">
                  <p className="text-sm text-white/60">
                    {t("money.example", { fee: formatPaise(FEES_FROM_PAISE, locale) })}
                  </p>
                  <div className="mt-6 flex h-3 overflow-hidden rounded-full bg-white/10">
                    <AnimatedBar value={teacherPct} className="bg-marigold-500" track={false} />
                  </div>
                  <div className="mt-6 grid grid-cols-2 gap-4">
                    <div>
                      <p className="font-display text-5xl">
                        <NumberTicker value={teacherPct} locale={numberLocale} />%
                      </p>
                      <p className="mt-1 text-sm text-white/60">
                        {t("money.teacher")} · {formatPaise(feeTeacher, locale)}
                      </p>
                    </div>
                    <div>
                      <p className="font-display text-5xl text-white/50">{commission}%</p>
                      <p className="mt-1 text-sm text-white/60">
                        {t("money.sarita")} · {formatPaise(feeSarita, locale)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-auto pt-8 text-sm font-semibold text-marigold-300">
                    {t("points.payHeldTitle")}
                  </p>
                </div>
              </Reveal>
              {modes.map(({ icon: Icon, title, body, tag }, index) => (
                <Reveal key={title} delay={0.08 + index * 0.08}>
                  <div className="h-full rounded-[1.75rem] bg-white p-7 ring-1 ring-ink/[0.07]">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-ivory ring-1 ring-ink/[0.08]">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <span className="rounded-full bg-ivory px-3 py-1 text-xs font-bold text-ink/70 ring-1 ring-ink/[0.08]">
                        {tag}
                      </span>
                    </div>
                    <p className="mt-5 text-xl font-bold">{title}</p>
                    <p className="mt-2 leading-relaxed text-ink/60">{body}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </section>

          {/* ───────── How it works ───────── */}
          <section
            id="how"
            className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-24 md:pt-32"
            aria-labelledby="how-title"
          >
            <Reveal className="max-w-2xl">
              <Eyebrow>{t("how.eyebrow")}</Eyebrow>
              <h2
                id="how-title"
                className="mt-5 font-display text-[2rem] leading-[1.2] tracking-tight md:text-5xl md:leading-[1.15]"
              >
                {t("stepsTitle")}
              </h2>
            </Reveal>
            <ol className="mt-12 grid border-t border-ink/10 md:grid-cols-3">
              {steps.map((step, index) => (
                <Reveal
                  as="li"
                  key={step.title}
                  delay={index * 0.1}
                  className={cn(
                    "py-8 md:pr-8",
                    index > 0 && "border-t border-ink/10 md:border-t-0 md:border-l md:pl-8",
                  )}
                >
                  <p className="font-display text-6xl text-marigold-500/90 tabular-nums">0{index + 1}</p>
                  <p className="mt-5 text-lg font-bold">{step.title}</p>
                  <p className="mt-1.5 text-ink/60">{step.body}</p>
                </Reveal>
              ))}
            </ol>
          </section>

          {/* ───────── FAQ ───────── */}
          <section
            id="faq"
            className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-20 md:pt-28"
            aria-labelledby="faq-title"
          >
            <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
              <Reveal>
                <div className="lg:sticky lg:top-28">
                  <Eyebrow>{t("faqEyebrow")}</Eyebrow>
                  <h2
                    id="faq-title"
                    className="mt-5 font-display text-[2rem] leading-[1.2] tracking-tight md:text-5xl md:leading-[1.15]"
                  >
                    {t("faqTitle")}
                  </h2>
                  <div className="mt-8 rounded-[1.75rem] bg-white p-6 ring-1 ring-ink/[0.07]">
                    <p className="font-bold">{t("faqHelp")}</p>
                    <p className="mt-1 text-sm text-ink/60">{t("faqHelpBody")}</p>
                    <a
                      href={whatsappLink(wa)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#25d366]/10 px-4 text-sm font-bold text-[#128c4a] transition-colors hover:bg-[#25d366]/20"
                    >
                      <MessageCircle className="size-4" aria-hidden="true" />
                      {t("faqHelpCta")}
                    </a>
                  </div>
                </div>
              </Reveal>
              <div className="border-t border-ink/10">
                {faqs.map((faq, index) => (
                  <Reveal key={faq.q} delay={Math.min(index, 4) * 0.04} y={10}>
                    <details className="group border-b border-ink/10">
                      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                        {faq.q}
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full ring-1 ring-ink/15 transition-[transform,background-color] duration-300 group-open:rotate-180 group-open:bg-ink group-open:text-white">
                          <ChevronDown className="size-4" aria-hidden="true" />
                        </span>
                      </summary>
                      <p className="max-w-2xl pb-6 leading-relaxed text-ink/65">{faq.a}</p>
                    </details>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>

          {/* ───────── Final call to action ───────── */}
          <section className="px-4 pt-24 pb-16 md:pt-32">
            <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2.25rem]">
              <Dusk />
              <div className="relative grid gap-10 px-6 pt-12 pb-4 md:px-12 md:pt-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
                <Reveal>
                  <Eyebrow>{t("finalEyebrow")}</Eyebrow>
                  <h2 className="mt-5 font-display text-[2.4rem] leading-[1.12] tracking-tight md:text-6xl">
                    {t("finalTitle")}
                  </h2>
                  <p className="mt-4 text-lg text-ink/70">{t("finalBody")}</p>
                  <div className="mt-8 flex flex-wrap gap-3">
                    <Link href="/request" className={inkButton("text-base")}>
                      {t("ctaPrimary")}
                      <ArrowRight
                        className="size-4.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                    <Link href="/teach" className={glassButton("text-base")}>
                      <GraduationCap className="size-4.5" aria-hidden="true" />
                      {t("teacherCta")}
                    </Link>
                  </div>
                </Reveal>
                <Reveal delay={0.12}>
                  <div className="glass-strong rounded-[1.75rem] p-6">
                    <p className="font-bold">{t("teacherTitle")}</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink/65">
                      {t("teacherBody", { pct: teacherPct })}
                    </p>
                  </div>
                </Reveal>
              </div>
              <GhatSkyline className="relative h-24 sm:h-32" />
            </div>
          </section>
        </main>
        <SiteFooter />

        {/* Always-visible call to action on phones */}
        <div className="fixed inset-x-0 bottom-0 z-40 p-3 md:hidden">
          <div className="glass rounded-full p-1.5">
            <Link href="/request" className={inkButton("w-full")}>
              {t("ctaPrimary")}
              <ArrowRight className="size-4.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </HomeMotion>
  );
}
