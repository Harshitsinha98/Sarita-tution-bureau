import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, inputClass, type Tone } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { classLabel, formatDate, optionLabel } from "@/lib/format";
import { resultGuarantee, type GuaranteeStatus, type MetricAssessment } from "@/lib/metrics";
import { formatPaise } from "@/lib/money";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDate } from "@/lib/time";
import { addNeutralTestAction, applyResultGuaranteeAction } from "./actions";

type Props = { params: Promise<{ locale: string }> };

type AssignmentRow = {
  id: string;
  status: string;
  mode: "home" | "online" | "hybrid";
  subjects: string[];
  started_at: string | null;
  commission_pct: number;
  students: { first_name: string; class: string } | null;
  teachers: { profiles: { full_name: string | null } | null } | null;
};
type TestRow = MetricAssessment & { assignment_id: string };

const tone: Record<GuaranteeStatus["state"], Tone> = {
  no_baseline: "warning",
  too_early: "neutral",
  needs_test: "warning",
  met: "success",
  not_met: "danger",
};

/** Sarita neutral tests (taken by staff, not the teacher) and the result guarantee per child. */
export default async function TestsPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const staff = await requireArea("admin", locale);
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const money = (p: number) => formatPaise(p, locale);
  const today = istDate();

  const { data } = await supabase
    .from("assignments")
    .select("id, status, mode, subjects, started_at, commission_pct, students(first_name, class), teachers(profiles(full_name))")
    .in("status", ["active", "paused"])
    .order("started_at", { ascending: true })
    .limit(200);
  const rows = (data ?? []) as unknown as AssignmentRow[];
  const ids = rows.map((r) => r.id);
  const [{ data: testData }, { data: cycleData }, { data: creditData }] = ids.length
    ? await Promise.all([
        supabase.from("assessments").select("assignment_id, type, subject, score, max_score, taken_on, source").in("assignment_id", ids),
        supabase.from("billing_cycles").select("assignment_id, cycle_no, amount_paise").in("assignment_id", ids).eq("status", "paid"),
        supabase.from("credits").select("assignment_id, amount_paise").in("assignment_id", ids).eq("reason", "result_guarantee"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const tests = ((testData ?? []) as unknown as TestRow[]).map((x) => ({ ...x, score: Number(x.score), max_score: Number(x.max_score) }));
  const lastPaid = new Map<string, { cycle_no: number; amount_paise: number }>();
  for (const c of (cycleData ?? []) as { assignment_id: string; cycle_no: number; amount_paise: number }[]) {
    const prev = lastPaid.get(c.assignment_id);
    if (!prev || c.cycle_no > prev.cycle_no) lastPaid.set(c.assignment_id, c);
  }
  const credited = new Map(((creditData ?? []) as { assignment_id: string; amount_paise: number }[]).map((c) => [c.assignment_id, c.amount_paise]));

  const statusText = (s: GuaranteeStatus) => {
    switch (s.state) {
      case "too_early":
      case "needs_test":
        return t(`tests.state.${s.state}`, { date: formatDate(s.checkFrom, locale) });
      case "met":
      case "not_met":
        return t(`tests.state.${s.state}`, { from: s.baselinePct, to: s.latestPct, pts: s.improvementPts });
      default:
        return t("tests.state.no_baseline");
    }
  };

  return (
    <>
      <PageTitle
        title={t("tests.title")}
        subtitle={t("tests.subtitle", { months: catalog.resultGuaranteeMonths, pts: catalog.resultGuaranteeMinPts })}
      />
      {rows.length === 0 && <EmptyNote>{t("tests.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {rows.map((a) => {
          const own = tests.filter((x) => x.assignment_id === a.id);
          const sarita = own.filter((x) => x.source === "sarita").sort((x, y) => y.taken_on.localeCompare(x.taken_on));
          const status = a.started_at
            ? resultGuarantee({
                assessments: own,
                startedOn: istDate(new Date(a.started_at)),
                today,
                months: catalog.resultGuaranteeMonths,
                minPts: catalog.resultGuaranteeMinPts,
                lastPaidCycleAmountPaise: lastPaid.get(a.id)?.amount_paise ?? 0,
                commissionPct: Number(a.commission_pct),
              })
            : ({ state: "no_baseline" } as const);
          const subjects = a.subjects.filter((s) => s !== "all");
          const creditDone = credited.get(a.id);
          return (
            <li key={a.id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">
                    {a.students?.first_name} · {classLabel(catalog, a.students?.class, locale)} · {a.teachers?.profiles?.full_name}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="neutral">{t(`mode.${a.mode}`)}</Badge>
                    <Badge tone={tone[status.state]}>{statusText(status)}</Badge>
                  </div>
                </div>
                {sarita.length > 0 ? (
                  <p className="mt-1 text-sm text-muted">
                    {sarita
                      .slice(0, 4)
                      .map((x) => `${formatDate(x.taken_on, locale)} ${t(`tests.type.${x.type === "baseline" ? "baseline" : "monthly"}`)} ${optionLabel(catalog.subjects, x.subject, locale)} ${x.score}/${x.max_score}`)
                      .join(" · ")}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-muted">{t("tests.noTests")}</p>
                )}

                {status.state === "not_met" &&
                  (creditDone ? (
                    <p className="mt-2 text-sm font-semibold text-success">{t("tests.credited", { amount: money(creditDone) })}</p>
                  ) : staff.role === "admin" ? (
                    <form action={applyResultGuaranteeAction} className="mt-2">
                      <input type="hidden" name="assignmentId" value={a.id} />
                      <SubmitButton variant="secondary" confirm={t("tests.applyCredit", { amount: money(status.creditPaise) })}>
                        {t("tests.applyCredit", { amount: money(status.creditPaise) })}
                      </SubmitButton>
                    </form>
                  ) : (
                    <p className="mt-2 text-sm text-muted">{t("tests.adminOnly")}</p>
                  ))}

                <details className="mt-3 rounded-2xl bg-canvas p-3">
                  <summary className="cursor-pointer font-semibold text-brand-700">{t("tests.add")}</summary>
                  <form action={addNeutralTestAction} className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-6">
                    <input type="hidden" name="assignmentId" value={a.id} />
                    <select name="type" defaultValue={sarita.some((x) => x.type === "baseline") ? "monthly" : "baseline"} className={inputClass} aria-label={t("tests.typeLabel")}>
                      <option value="baseline">{t("tests.type.baseline")}</option>
                      <option value="monthly">{t("tests.type.monthly")}</option>
                    </select>
                    <select name="subject" className={inputClass} aria-label={t("tests.subject")}>
                      {(subjects.length ? subjects : ["maths", "science", "english"]).map((s) => (
                        <option key={s} value={s}>
                          {optionLabel(catalog.subjects, s, locale)}
                        </option>
                      ))}
                    </select>
                    <input name="score" type="number" inputMode="decimal" min={0} step="0.5" required placeholder={t("workflow.scoreLabel")} aria-label={t("workflow.scoreLabel")} className={inputClass} />
                    <input name="max" type="number" inputMode="decimal" min={1} step="0.5" required defaultValue={20} aria-label={t("workflow.maxLabel")} className={inputClass} />
                    <input name="takenOn" type="date" required defaultValue={today} max={today} aria-label={t("tests.date")} className={inputClass} />
                    <SubmitButton>{t("tests.save")}</SubmitButton>
                    <input name="notes" maxLength={500} placeholder={t("tests.notes")} className={`${inputClass} col-span-2 md:col-span-6`} />
                  </form>
                </details>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
