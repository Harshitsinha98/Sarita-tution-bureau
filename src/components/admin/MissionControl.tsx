import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Bell,
  CalendarCheck,
  Check,
  ClipboardList,
  GraduationCap,
  House,
  IndianRupee,
  MapPin,
  MessageSquare,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AiBriefButton } from "./AiBriefButton";
import { Bars, Ring, Sparkline, StackedDays } from "./charts";
import { Link } from "@/i18n/navigation";
import type { Dashboard } from "@/lib/admin/dashboard";
import type { LiveState } from "@/lib/admin/dashboard-math";
import { formatPaise } from "@/lib/money";
import { IST_OFFSET_MS } from "@/lib/time";
import { cn } from "@/lib/utils";

const STATE_STYLE: Record<LiveState, string> = {
  upcoming: "bg-navy/[0.06] text-navy/60",
  waiting: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  live: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  held: "bg-navy text-white",
  late: "bg-orange-50 text-saffron-ink ring-1 ring-orange-200",
  absent: "bg-red-50 text-danger ring-1 ring-red-200",
  student_absent: "bg-navy/[0.06] text-navy/60",
  cancelled: "bg-navy/[0.04] text-navy/40 line-through",
};

function Panel({
  title,
  action,
  className,
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("glass min-w-0 rounded-[1.375rem] p-5", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-navy">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-navy/55 transition-colors hover:bg-white hover:text-navy"
    >
      {children}
      <ArrowUpRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

function Trend({ pct, label, none }: { pct: number | null; label: (p: number) => string; none: string }) {
  if (pct === null) return <span className="text-xs text-navy/45">{none}</span>;
  const up = pct >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-semibold",
        up ? "text-emerald-700" : "text-danger",
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {label(Math.abs(pct))}
    </span>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  foot,
  spark,
  href,
  tone = "saffron",
  delay,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  foot?: ReactNode;
  spark?: number[];
  href: string;
  tone?: "saffron" | "navy" | "emerald";
  delay: number;
}) {
  return (
    <Link
      href={href}
      className="glass group relative flex animate-rise flex-col overflow-hidden rounded-[1.25rem] p-4 transition-[translate,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_24px_40px_-28px_rgb(16_20_38/0.45)]"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center justify-between">
        <span className="flex size-8 items-center justify-center rounded-xl bg-navy/[0.06] text-navy/70 transition-colors group-hover:bg-navy group-hover:text-white">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <ArrowUpRight
          className="size-4 text-navy/25 transition-colors group-hover:text-navy/60"
          aria-hidden="true"
        />
      </div>
      <p className="mt-3 text-[12.5px] font-medium text-navy/55">{label}</p>
      <p className="mt-0.5 text-[1.65rem] leading-tight font-semibold tracking-tight text-navy tabular-nums">
        {value}
      </p>
      <div className="mt-1 min-h-4">{foot}</div>
      {spark && <Sparkline values={spark} tone={tone} className="mt-2" />}
    </Link>
  );
}

/** Hour of the day in India, for the greeting. */
function istHourNow(): number {
  return new Date(Date.now() + IST_OFFSET_MS).getUTCHours();
}

function istClock(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

/** The dashboard view (data in, markup out), separate from loading so it can be rendered on its own. */
export async function MissionControl({
  d,
  locale,
  name,
  schemaOutdated = false,
}: {
  d: Dashboard;
  locale: "hi" | "en";
  name: string | null;
  schemaOutdated?: boolean;
}) {
  const t = await getTranslations("admin.console");
  const money = (p: number) => formatPaise(p, locale);
  const compact = (p: number) =>
    new Intl.NumberFormat(locale === "hi" ? "hi-IN" : "en-IN", {
      style: "currency",
      currency: "INR",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(p / 100);

  const istHour = istHourNow();
  const greeting =
    istHour < 12
      ? t("home.greetingMorning")
      : istHour < 17
        ? t("home.greetingAfternoon")
        : t("home.greetingEvening");
  const dateLabel = new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const firstName = name?.split(" ")[0];
  const vs = (p: number) => t("home.vsLast", { pct: p });
  const monthLabel = (m: string) =>
    new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", { month: "short", timeZone: "UTC" }).format(
      new Date(`${m}-01T00:00:00Z`),
    );
  const maxFunnel = Math.max(1, d.funnel[0]?.count ?? 0);
  const maxArea = Math.max(1, ...d.areas.map((a) => a.count));
  const queue = [
    { key: "newRequests", n: d.counts.newRequests, href: "/admin/requests", icon: ClipboardList },
    { key: "pendingMessages", n: d.counts.pendingMessages, href: "/admin/messages", icon: MessageSquare },
    { key: "teachersPending", n: d.counts.teachersPending, href: "/admin/teachers", icon: GraduationCap },
    { key: "payoutsPending", n: d.counts.payoutsPending, href: "/admin/payouts", icon: Banknote },
  ] as const;

  return (
    <div className="space-y-5">
      {/* Greeting + AI brief */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_26rem] xl:items-stretch">
        <div className="flex animate-rise flex-col justify-end py-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-navy/55">
            <span className="relative flex size-2" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/70 motion-reduce:hidden" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            {t("live")} · {dateLabel}
          </p>
          <h1 className="mt-2 font-display text-[2.1rem] leading-tight text-navy [html[lang=en]_&]:font-semibold [html[lang=en]_&]:tracking-tight sm:text-[2.6rem]">
            {greeting}
            {firstName ? `, ${firstName}` : ""}.
          </h1>
          <p className="mt-1 text-navy/60">{t("home.subtitle")}</p>
          {!d.ok && (
            <p className="mt-3 w-fit rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 ring-1 ring-amber-200">
              {schemaOutdated ? t("home.schemaOutdated") : t("home.notConfigured")}{" "}
              <Link href="/admin/settings#system-status" className="underline underline-offset-2">
                {t("home.openStatus")}
              </Link>
            </p>
          )}
        </div>
        <section
          className="relative animate-rise overflow-hidden rounded-[1.375rem] bg-navy p-5 text-white shadow-[0_30px_60px_-36px_rgb(16_20_38/0.9)]"
          style={{ animationDelay: "80ms" }}
        >
          <div
            aria-hidden="true"
            className="absolute -top-24 -right-16 size-64 rounded-full bg-[radial-gradient(closest-side,rgb(242_106_33/0.45),transparent)]"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-24 -left-10 size-56 rounded-full bg-[radial-gradient(closest-side,rgb(139_123_255/0.35),transparent)]"
          />
          <div className="relative">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-saffron">
              <Sparkles className="size-4" aria-hidden="true" />
              {t("home.briefTitle")}
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-white/75">{t("home.briefBody")}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <AiBriefButton
                label={t("home.briefCta")}
                prompt={t("ai.suggestions.brief")}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-navy transition-colors hover:bg-white/90"
              />
              <AiBriefButton
                label={t("ai.suggestions.plan")}
                prompt={t("ai.suggestions.plan")}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/15 transition-colors hover:bg-white/15"
              />
            </div>
          </div>
        </section>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi
          icon={Users}
          label={t("home.kpiActive")}
          value={d.counts.activeStudents}
          href="/admin/students"
          delay={0}
          foot={<Trend pct={d.heldTrendPct} label={vs} none={t("home.noBaseline")} />}
          spark={d.classes14d.map((x) => x.held)}
          tone="navy"
        />
        <Kpi
          icon={CalendarCheck}
          label={t("home.kpiClasses")}
          value={d.todayStats.total}
          href="/admin/today"
          delay={40}
          foot={
            <span className="text-xs text-navy/50">
              {t("home.ofTotal", { done: d.todayStats.done, total: d.todayStats.total })}
            </span>
          }
        />
        <Kpi
          icon={ClipboardList}
          label={t("home.kpiRequests")}
          value={d.requests30d}
          href="/admin/requests"
          delay={80}
          foot={<Trend pct={d.requestsTrendPct} label={vs} none={t("home.noBaseline")} />}
          spark={d.requestsDaily}
        />
        <Kpi
          icon={IndianRupee}
          label={t("home.kpiRevenue")}
          value={compact(d.collectedThisMonthPaise)}
          href="/admin/payments"
          delay={120}
          foot={<Trend pct={d.revenueTrendPct} label={vs} none={t("home.noBaseline")} />}
          spark={d.revenue6m.map((r) => r.paise)}
          tone="emerald"
        />
        <Kpi
          icon={Banknote}
          label={t("home.kpiDue")}
          value={compact(d.duePaise)}
          href="/admin/payments"
          delay={160}
          foot={
            d.overdueCycles > 0 ? (
              <span className="text-xs font-semibold text-danger">
                {t("home.overdue", { n: d.overdueCycles })}
              </span>
            ) : null
          }
        />
        <Kpi
          icon={Bell}
          label={t("home.kpiAlerts")}
          value={d.counts.openAlerts}
          href="/admin/alerts"
          delay={200}
          foot={
            <span className="text-xs text-navy/50">
              {t("home.severity", { high: d.alertsBySeverity.high, medium: d.alertsBySeverity.medium })}
            </span>
          }
        />
      </div>

      {/* Today + attention */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Panel
          title={t("home.todayTitle")}
          action={<PanelLink href="/admin/today">{t("home.openToday")}</PanelLink>}
        >
          <div className="mb-4 grid grid-cols-4 gap-2 text-center">
            {[
              { n: d.todayStats.done, label: t("home.state.held"), cls: "text-navy" },
              { n: d.todayStats.live, label: t("home.state.live"), cls: "text-emerald-700" },
              { n: d.todayStats.upcoming, label: t("home.state.upcoming"), cls: "text-navy/70" },
              {
                n: d.todayStats.problems,
                label: t("home.state.absent"),
                cls: d.todayStats.problems ? "text-danger" : "text-navy/40",
              },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-white/60 py-2.5 ring-1 ring-navy/[0.05]">
                <p className={cn("text-xl font-semibold tabular-nums", s.cls)}>{s.n}</p>
                <p className="text-[11px] text-navy/50">{s.label}</p>
              </div>
            ))}
          </div>
          {d.classesToday.length === 0 ? (
            <p className="rounded-xl border border-dashed border-navy/15 py-8 text-center text-sm text-navy/50">
              {t("home.todayEmpty")}
            </p>
          ) : (
            <ol className="relative max-h-[30rem] space-y-1.5 overflow-y-auto pr-1">
              {d.classesToday.map((c, i) => (
                <li
                  key={c.id}
                  className="grid animate-rise grid-cols-[4.5rem_1fr_auto] items-center gap-3 rounded-xl bg-white/55 px-3 py-2.5 ring-1 ring-navy/[0.05]"
                  style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                >
                  <span className="text-[13px] font-semibold text-navy/70 tabular-nums">
                    {istClock(c.start, locale)}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 truncate text-[14px] font-medium text-navy">
                      {c.mode === "online" ? (
                        <Video className="size-3.5 shrink-0 text-navy/40" aria-hidden="true" />
                      ) : (
                        <House className="size-3.5 shrink-0 text-navy/40" aria-hidden="true" />
                      )}
                      {c.child}
                      {c.className && <span className="text-navy/45">· {c.className}</span>}
                    </span>
                    <span className="block truncate text-xs text-navy/50">
                      {c.teacher}
                      {c.backup && (
                        <span className="ml-1.5 rounded bg-lavender px-1 text-[10px] font-semibold text-[#4934cc]">
                          {t("home.backup")}
                        </span>
                      )}
                      {(c.confirmation === "confirmed" || c.confirmation === "auto_confirmed") && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 text-emerald-700">
                          <Check className="size-3" aria-hidden="true" />
                          {t("home.confirmed")}
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap",
                      STATE_STYLE[c.state],
                    )}
                  >
                    {t(`home.state.${c.state}`)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel
          title={t("home.alertsTitle")}
          action={<PanelLink href="/admin/alerts">{t("home.openAlerts")}</PanelLink>}
        >
          {d.alerts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-navy/15 py-8 text-center text-sm text-navy/50">
              {t("home.alertsEmpty")}
            </p>
          ) : (
            <ul className="space-y-2">
              {d.alerts.map((a) => {
                const key = `alertType.${a.type}` as never;
                const known = t.has(key);
                return (
                  <li key={a.id}>
                    <Link
                      href="/admin/alerts"
                      className="flex items-center gap-3 rounded-xl bg-white/55 px-3 py-2.5 ring-1 ring-navy/[0.05] transition-colors hover:bg-white"
                    >
                      <span
                        className={cn(
                          "size-2.5 shrink-0 rounded-full",
                          a.severity === "high"
                            ? "bg-danger"
                            : a.severity === "medium"
                              ? "bg-saffron"
                              : "bg-navy/25",
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-navy">
                          {known ? t(key) : a.type}
                        </span>
                        <span className="block text-xs text-navy/45">{istClock(a.createdAt, locale)}</span>
                      </span>
                      <ArrowRight className="size-4 text-navy/30" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-4 border-t border-dashed border-navy/10 pt-4">
            <p className="mb-2.5 text-xs font-semibold text-navy/50">{t("home.queueTitle")}</p>
            <ul className="grid grid-cols-2 gap-2">
              {queue.map(({ key, n, href, icon: Icon }) => (
                <li key={key}>
                  <Link
                    href={href}
                    className="flex h-full flex-col rounded-xl bg-white/55 p-3 ring-1 ring-navy/[0.05] transition-colors hover:bg-white"
                  >
                    <span className="flex items-center justify-between">
                      <Icon className="size-4 text-navy/45" aria-hidden="true" />
                      <span
                        className={cn("text-lg font-semibold tabular-nums", n ? "text-navy" : "text-navy/30")}
                      >
                        {n}
                      </span>
                    </span>
                    <span className="mt-1 text-[11.5px] leading-snug text-navy/55">
                      {t(`home.queue.${key}`)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      </div>

      {/* Funnel, revenue, classes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel title={t("home.funnelTitle")} action={<PanelLink href="/admin/kpis">KPIs</PanelLink>}>
          <ol className="space-y-2.5">
            {d.funnel.map((s, i) => (
              <li key={s.stage}>
                <div className="mb-1 flex items-baseline justify-between text-[13px]">
                  <span className="font-medium text-navy/75">{t(`home.stage.${s.stage as "new"}`)}</span>
                  <span className="flex items-baseline gap-2">
                    {s.conversionPct !== null && (
                      <span className="text-[11px] text-navy/40">{s.conversionPct}%</span>
                    )}
                    <span className="font-semibold text-navy tabular-nums">{s.count}</span>
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-navy/[0.06]">
                  <div
                    className="h-full origin-left animate-rise rounded-full"
                    style={{
                      width: `${Math.max(2, (s.count / maxFunnel) * 100)}%`,
                      background: `linear-gradient(90deg, #101426, ${["#2b2f55", "#4a3f8f", "#8b5cf6", "#f26a21", "#d9520f"][i]})`,
                      animationDelay: `${i * 70}ms`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel
          title={t("home.revenueTitle")}
          action={
            <span className="text-xs font-semibold text-navy/55">{money(d.collectedThisMonthPaise)}</span>
          }
        >
          <Bars
            data={d.revenue6m.map((r) => ({ key: r.month, label: monthLabel(r.month), value: r.paise }))}
            label={t("home.revenueTitle")}
            format={compact}
          />
        </Panel>
        <Panel
          title={t("home.classesTitle")}
          action={<span className="text-xs font-semibold text-navy/55">{d.heldThisWeek}</span>}
        >
          <StackedDays
            data={d.classes14d}
            label={t("home.classesTitle")}
            heldLabel={t("home.held")}
            missedLabel={t("home.missed")}
          />
        </Panel>
      </div>

      {/* Teachers + areas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Panel
          title={t("home.teachersTitle")}
          action={<PanelLink href="/admin/teachers">{t("home.classes")}</PanelLink>}
        >
          {d.teachers.length === 0 ? (
            <p className="rounded-xl border border-dashed border-navy/15 py-8 text-center text-sm text-navy/50">
              {t("home.teachersEmpty")}
            </p>
          ) : (
            <ul className="space-y-2">
              {d.teachers.map((tc, i) => (
                <li
                  key={tc.id}
                  className="flex items-center gap-3 rounded-xl bg-white/55 px-3 py-2.5 ring-1 ring-navy/[0.05]"
                >
                  <span className="w-5 text-center text-xs font-semibold text-navy/35 tabular-nums">
                    {i + 1}
                  </span>
                  <span className="relative flex size-11 shrink-0 items-center justify-center">
                    <Ring pct={tc.reliabilityPct} />
                    <span className="absolute text-[11px] font-bold text-navy tabular-nums">
                      {tc.reliabilityPct}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-navy">{tc.name}</span>
                    <span className="block text-xs text-navy/50">
                      {tc.held} {t("home.classes")} · {tc.late} {t("home.state.late")} · {tc.absent}{" "}
                      {t("home.state.absent")}
                    </span>
                  </span>
                  {tc.rating !== null && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                      <Star className="size-3 fill-current" aria-hidden="true" />
                      {Number(tc.rating).toFixed(1)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("home.areasTitle")}>
          {d.areas.length === 0 ? (
            <p className="rounded-xl border border-dashed border-navy/15 py-8 text-center text-sm text-navy/50">
              {t("home.areasEmpty")}
            </p>
          ) : (
            <ul className="space-y-3">
              {d.areas.map((a, i) => (
                <li key={a.name}>
                  <div className="mb-1 flex items-center justify-between text-[13px]">
                    <span className="flex items-center gap-1.5 font-medium text-navy/75">
                      <MapPin className="size-3.5 text-saffron-ink" aria-hidden="true" />
                      {a.name}
                    </span>
                    <span className="font-semibold text-navy tabular-nums">{a.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-navy/[0.06]">
                    <div
                      className="h-full animate-rise rounded-full bg-navy/70"
                      style={{ width: `${(a.count / maxArea) * 100}%`, animationDelay: `${i * 60}ms` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
