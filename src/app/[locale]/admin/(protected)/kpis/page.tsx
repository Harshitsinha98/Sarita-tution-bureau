import { getTranslations } from "next-intl/server";
import { Card, PageTitle, SectionTitle, Stat, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { settingNumber } from "@/lib/admin-settings";
import { requireArea } from "@/lib/auth/session";
import { loadKpis } from "@/lib/kpis";
import { formatPaise } from "@/lib/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { saveAdSpend } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

export default async function KpiPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const staff = await requireArea("admin", locale);
  const t = await getTranslations("ops.kpis");
  const k = await loadKpis(await createSupabaseServerClient());
  const [demoTarget, renewalTarget] = await Promise.all([settingNumber("kpi_demo_to_paid_target", 50), settingNumber("kpi_month2_renewal_target", 60)]);
  const money = (p: number) => formatPaise(p, locale);
  const p = (v: number | null) => (v === null ? t("none") : `${v}%`);
  const max = Math.max(1, ...k.requestsPerWeek.map((w) => w.count));

  return (
    <>
      <PageTitle title={t("title")} subtitle={t("subtitle")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("demoToPaid")} value={p(k.demoToPaidPct)} hint={t("target", { value: `${demoTarget}%` })} tone={k.demoToPaidPct !== null && k.demoToPaidPct >= demoTarget ? "success" : undefined} />
        <Stat label={t("month2Renewal")} value={p(k.month2RenewalPct)} hint={t("target", { value: `${renewalTarget}%` })} tone={k.month2RenewalPct !== null && k.month2RenewalPct >= renewalTarget ? "success" : undefined} />
        <Stat
          label={t("activeStudents")}
          value={k.activeStudents}
          hint={t("byMode", { home: k.activeByMode.home, online: k.activeByMode.online, hybrid: k.activeByMode.hybrid })}
        />
        <Stat label={t("backupClasses")} value={k.backupClasses30d} hint={t("last30")} />
        <Stat label={t("noShowRate")} value={p(k.noShowRatePct)} tone={k.noShowRatePct && k.noShowRatePct > 5 ? "danger" : undefined} />
        <Stat label={t("responseTime")} value={k.avgResponseHours === null ? t("none") : t("hours", { value: k.avgResponseHours })} />
        <Stat label={t("replacementRate")} value={p(k.replacementRatePct)} />
        <Stat label={t("grossMargin")} value={money(k.grossMarginPaise)} hint={`${money(k.feesThisMonthPaise)} − ${money(k.payoutsThisMonthPaise)}`} />
        <Stat label={t("costPerStudent")} value={k.costPerPaidStudentPaise === null ? t("none") : money(k.costPerPaidStudentPaise)} hint={`${money(k.adSpendPaise)} / ${k.newPaidThisMonth}`} />
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>{t("requestsWeek")}</SectionTitle>
          <div className="flex h-40 items-end gap-2" role="img" aria-label={t("requestsWeek")}>
            {k.requestsPerWeek.map((w) => (
              <div key={w.week} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-xs font-bold">{w.count}</span>
                <div className="w-full rounded-t-lg bg-brand-500" style={{ height: `${(w.count / max) * 100}%`, minHeight: 4 }} />
                <span className="text-[10px] text-muted">{w.week.slice(5)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle>{t("bySource")}</SectionTitle>
          <ul className="space-y-1">
            {k.bySource.map((s) => (
              <li key={s.source} className="flex justify-between">
                <span>{s.source}</span>
                <span className="font-bold">{s.count}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {staff.role === "admin" && (
        <Card className="mt-5">
          <form action={saveAdSpend} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="month" value={k.month} />
            <label className="text-sm font-semibold">
              {t("adSpend")} · {k.month}
              <input name="rupees" type="number" min={0} step="1" defaultValue={k.adSpendPaise / 100} className={`${inputClass} mt-1`} />
            </label>
            <SubmitButton variant="secondary">{t("saveSpend")}</SubmitButton>
          </form>
        </Card>
      )}
    </>
  );
}
