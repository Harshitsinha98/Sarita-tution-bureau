import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { formatDate } from "@/lib/format";
import { monthLabel } from "@/lib/reports";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { generateReportsAction, saveReport, sendReport } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

type Row = {
  id: string;
  period_start: string;
  metrics: { attendance_pct: number | null; homework_pct: number | null; baseline_pct: number | null; latest_pct: number | null };
  teacher_remark: string | null;
  parent_action: string | null;
  next_plan: string | null;
  sent_at: string | null;
  assignments: { students: { first_name: string } | null; teachers: { profiles: { full_name: string | null } } | null } | null;
};

export default async function AdminReports({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("monthly_reports")
    .select("id, period_start, metrics, teacher_remark, parent_action, next_plan, sent_at, assignments(students(first_name), teachers(profiles(full_name)))")
    .order("period_start", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <PageTitle
        title={t("ops.reports.title")}
        subtitle={t("ops.reports.subtitle")}
        action={
          <form action={generateReportsAction}>
            <SubmitButton variant="secondary">{t("ops.reports.generate")}</SubmitButton>
          </form>
        }
      />
      {rows.length === 0 && <EmptyNote>{t("ops.reports.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">
                    {r.assignments?.students?.first_name} · {monthLabel(r.period_start, locale)}
                  </p>
                  <p className="text-sm text-muted">
                    {r.assignments?.teachers?.profiles?.full_name} · {t("report.attendance")} {r.metrics.attendance_pct ?? "—"}% · {t("report.homework")} {r.metrics.homework_pct ?? "—"}% · {r.metrics.baseline_pct ?? "—"}% → {r.metrics.latest_pct ?? "—"}%
                  </p>
                </div>
                {r.sent_at ? <Badge tone="success">{t("ops.reports.sent", { date: formatDate(r.sent_at, locale) })}</Badge> : <Badge tone="warning">—</Badge>}
              </div>
              <details className="mt-3">
                <summary className="min-h-11 cursor-pointer content-center font-semibold text-brand-700">{t("ops.reports.edit")}</summary>
                <form action={saveReport} className="mt-2 space-y-2">
                  <input type="hidden" name="reportId" value={r.id} />
                  <textarea name="teacherRemark" rows={2} maxLength={1000} defaultValue={r.teacher_remark ?? ""} placeholder={t("ops.reports.teacherRemark")} className={`${inputClass} py-3`} />
                  <textarea name="parentAction" rows={2} maxLength={1000} defaultValue={r.parent_action ?? ""} placeholder={t("ops.reports.parentAction")} className={`${inputClass} py-3`} />
                  <textarea name="nextPlan" rows={2} maxLength={1000} defaultValue={r.next_plan ?? ""} placeholder={t("ops.reports.nextPlan")} className={`${inputClass} py-3`} />
                  <SubmitButton variant="secondary">{t("ops.reports.save")}</SubmitButton>
                </form>
              </details>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={`/api/reports/${r.id}/image`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline">
                  {t("ops.reports.preview")}
                </a>
                <form action={sendReport}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <SubmitButton>{t("ops.reports.send")}</SubmitButton>
                </form>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
