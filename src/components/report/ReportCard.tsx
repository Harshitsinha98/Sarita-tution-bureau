import { ArrowRight, TrendingDown, TrendingUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/brand/LogoMark";
import { classLabel, subjectsLabel } from "@/lib/format";
import { monthLabel, type ReportData } from "@/lib/reports";
import { getPublicCatalog } from "@/lib/settings";

function Bar({ label, value }: { label: string; value: number | null }) {
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="font-bold">{value === null ? "—" : `${value}%`}</span>
      </div>
      <div className="mt-1 h-2.5 rounded-full bg-canvas">
        <div className="h-2.5 rounded-full bg-brand-500" style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}

/** The report card as HTML (correct Hindi shaping; printable to PDF). */
export async function ReportCard({ report, locale }: { report: ReportData; locale: string }) {
  const t = await getTranslations("report");
  const catalog = await getPublicCatalog();
  const m = report.metrics;
  const improvement = m.improvement_pts;
  return (
    <article className="overflow-hidden rounded-[var(--radius-card)] bg-white ring-1 ring-line print:ring-0">
      <header className="flex items-center gap-3 bg-gradient-to-r from-brand-600 to-brand-800 p-5 text-white">
        <LogoMark className="size-10 shrink-0" />
        <div>
          <p className="text-sm text-white/80">{t("title")}</p>
          <h1 className="text-xl font-bold">
            {report.childName} · {classLabel(catalog, report.className, locale)}
          </h1>
          <p className="text-sm text-white/80">
            {t("month", { month: monthLabel(report.periodStart, locale) })} · {subjectsLabel(catalog, report.subjects, locale)}
            {report.teacherName ? ` · ${report.teacherName}` : ""}
          </p>
        </div>
      </header>
      <div className="space-y-5 p-5">
        <section>
          <h2 className="mb-2 font-bold">{t("baselineVsNow")}</h2>
          {m.verified_scores && <p className="-mt-1 mb-2 text-sm font-semibold text-success">{t("verifiedScores")}</p>}
          {m.baseline_pct !== null && m.latest_pct !== null ? (
            <div className="flex flex-wrap items-end gap-5">
              <div>
                <p className="text-sm text-muted">{t("baseline")}</p>
                <p className="text-3xl font-extrabold text-muted">{m.baseline_pct}%</p>
              </div>
              <ArrowRight className="mb-2 size-6 text-marigold-500" aria-hidden="true" />
              <div>
                <p className="text-sm text-muted">{t("now")}</p>
                <p className={`text-3xl font-extrabold ${improvement !== null && improvement >= 0 ? "text-success" : "text-danger"}`}>{m.latest_pct}%</p>
              </div>
              {improvement !== null && (
                <p className={`mb-1 flex items-center gap-1 font-semibold ${improvement >= 0 ? "text-success" : "text-danger"}`}>
                  {improvement >= 0 ? <TrendingUp className="size-5" aria-hidden="true" /> : <TrendingDown className="size-5" aria-hidden="true" />}
                  {improvement >= 0 ? t("improvement", { points: improvement }) : t("decline", { points: Math.abs(improvement) })}
                </p>
              )}
            </div>
          ) : (
            <p className="text-muted">{t("noTests")}</p>
          )}
        </section>
        <section className="space-y-3">
          <p className="text-sm font-semibold">{t("classes", { held: m.classes_held, planned: m.classes_planned })}</p>
          <Bar label={t("attendance")} value={m.attendance_pct} />
          <Bar label={t("onTime")} value={m.on_time_pct} />
          <Bar label={t("homework")} value={m.homework_pct} />
        </section>
        {m.topics.length > 0 && (
          <section>
            <h2 className="font-bold">{t("topics")}</h2>
            <p className="text-muted">{m.topics.slice(0, 12).join(", ")}</p>
          </section>
        )}
        {[
          { label: t("teacherRemark"), text: report.teacherRemark },
          { label: t("parentAction"), text: report.parentAction },
          { label: t("nextPlan"), text: report.nextPlan },
        ]
          .filter((x) => x.text)
          .map((x) => (
            <section key={x.label}>
              <h2 className="font-bold">{x.label}</h2>
              <p className="whitespace-pre-line">{x.text}</p>
            </section>
          ))}
      </div>
    </article>
  );
}
