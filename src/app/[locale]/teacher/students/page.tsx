import { getTranslations } from "next-intl/server";
import { Card, EmptyNote, PageTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { boardLabel, classLabel, formatDate, optionLabel } from "@/lib/format";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireApprovedTeacher } from "@/lib/teacher-guard";
import { istDate } from "@/lib/time";
import { weekdayChoices } from "@/lib/weekdays";
import { addAssessment } from "../actions";

type Props = { params: Promise<{ locale: string }> };

type Row = {
  id: string;
  status: string;
  subjects: string[];
  schedule: { weekday: number; start: string; minutes: number }[];
  students: { first_name: string; class: string; board: string } | null;
  assessments: { id: string; type: string; subject: string; score: number; max_score: number; taken_on: string }[];
};

export default async function TeacherStudents({ params }: Props) {
  const locale = toLocale((await params).locale);
  const { teacher } = await requireApprovedTeacher(locale);
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("assignments")
    .select("id, status, subjects, schedule, students(first_name, class, board), assessments(id, type, subject, score, max_score, taken_on, source)")
    .eq("teacher_id", teacher.id)
    .in("status", ["active", "paused", "pending_payment"])
    .order("created_at");
  const rows = (data ?? []) as unknown as Row[];
  const days = weekdayChoices(locale);
  const today = istDate();

  return (
    <div className="space-y-4">
      <PageTitle title={t("tp.students.title")} />
      {rows.length === 0 && <EmptyNote>{t("tp.students.empty")}</EmptyNote>}
      {rows.map((a) => {
        const subjects = a.subjects.filter((s) => s !== "all");
        const subjectOptions = subjects.length ? subjects : catalog.subjects.filter((s) => s.code !== "all").map((s) => s.code);
        const recent = [...a.assessments].sort((x, y) => y.taken_on.localeCompare(x.taken_on)).slice(0, 5);
        return (
          <Card key={a.id}>
            <p className="text-lg font-bold">
              {a.students?.first_name} · {classLabel(catalog, a.students?.class, locale)} · {boardLabel(catalog, a.students?.board, locale)}
            </p>
            <p className="text-sm text-muted">
              {t("tp.students.schedule")}: {a.schedule.map((s) => `${days.find((d) => d.code === String(s.weekday))?.label} ${s.start}`).join(", ")}
            </p>
            {recent.length > 0 && (
              <div className="mt-3">
                <p className="text-sm font-semibold">{t("tp.students.recentMarks")}</p>
                <ul className="text-sm">
                  {recent.map((m) => (
                    <li key={m.id}>
                      {formatDate(m.taken_on, locale)} · {optionLabel(catalog.subjects, m.subject, locale)} · {Number(m.score)}/{Number(m.max_score)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <details className="mt-3">
              <summary className="min-h-11 cursor-pointer content-center font-semibold text-brand-700">{t("tp.students.addMarks")}</summary>
              <form action={addAssessment} className="mt-2 grid grid-cols-2 gap-2">
                <input type="hidden" name="assignmentId" value={a.id} />
                <select name="type" className={inputClass} aria-label={t("tp.students.type")}>
                  <option value="monthly">{t("tp.students.typeMonthly")}</option>
                  <option value="adhoc">{t("tp.students.typeAdhoc")}</option>
                </select>
                <select name="subject" className={inputClass} aria-label={t("tp.students.subject")}>
                  {subjectOptions.map((s) => (
                    <option key={s} value={s}>
                      {optionLabel(catalog.subjects, s, locale)}
                    </option>
                  ))}
                </select>
                <input name="score" type="number" step="0.5" min={0} required placeholder={t("tp.students.score")} aria-label={t("tp.students.score")} className={inputClass} />
                <input name="max" type="number" step="0.5" min={1} required defaultValue={20} aria-label={t("tp.students.max")} className={inputClass} />
                <input name="takenOn" type="date" required defaultValue={today} max={today} aria-label={t("tp.students.date")} className={inputClass} />
                <input name="notes" maxLength={500} placeholder={t("tp.students.notes")} className={inputClass} />
                <div className="col-span-2">
                  <SubmitButton full>{t("common.save")}</SubmitButton>
                </div>
              </form>
            </details>
          </Card>
        );
      })}
    </div>
  );
}
