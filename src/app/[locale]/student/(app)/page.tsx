import { CalendarClock, CheckCircle2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ProgressChart } from "@/components/charts/ProgressChart";
import { Badge, Card, EmptyNote, SectionTitle, Stat } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDate, formatDateTime, optionLabel } from "@/lib/format";
import { progressPoints, type MetricAssessment } from "@/lib/metrics";
import { getPublicCatalog } from "@/lib/settings";
import { getStudentSession } from "@/lib/student-session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { istDate, istToUtc } from "@/lib/time";
import { markHomeworkDone } from "./actions";

type Props = { params: Promise<{ locale: string }> };

export default async function StudentHome({ params }: Props) {
  const locale = toLocale((await params).locale);
  const session = await getStudentSession();
  if (!session) return redirect({ href: "/student/login", locale });
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const db = createSupabaseAdminClient();

  // Every query is filtered to this one student's current assignments.
  const { data: assignments } = await db.from("assignments").select("id").eq("student_id", session.studentId).in("status", ["active", "paused"]);
  const ids = (assignments ?? []).map((a) => a.id as string);
  const nowIso = new Date().toISOString();
  const monthStart = istToUtc(`${istDate().slice(0, 7)}-01`, "00:00").toISOString();
  const [{ data: next }, { data: homework }, { data: tests }, { count: held }] = await Promise.all([
    ids.length ? db.from("sessions").select("scheduled_start").in("assignment_id", ids).eq("status", "scheduled").gt("scheduled_start", nowIso).order("scheduled_start").limit(1).maybeSingle() : Promise.resolve({ data: null }),
    ids.length
      ? db.from("homework").select("id, completion, student_done_at, sessions!inner(assignment_id, scheduled_start, homework_text)").in("sessions.assignment_id", ids).order("created_at", { ascending: false }).limit(10)
      : Promise.resolve({ data: [] }),
    ids.length ? db.from("assessments").select("type, subject, score, max_score, taken_on").in("assignment_id", ids).order("taken_on") : Promise.resolve({ data: [] }),
    ids.length ? db.from("sessions").select("id", { count: "exact", head: true }).in("assignment_id", ids).eq("status", "held").gte("scheduled_start", monthStart) : Promise.resolve({ count: 0 }),
  ]);
  const hw = (homework ?? []) as unknown as { id: string; completion: "done" | "partial" | "not_done" | "unmarked"; student_done_at: string | null; sessions: { scheduled_start: string; homework_text: string | null } }[];
  const testRows = (tests ?? []) as MetricAssessment[];
  const points = progressPoints(testRows, (d) => formatDate(d, locale).split(" ").slice(0, 2).join(" "), t("parent.child.baseline"));

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("student.hello", { name: session.firstName })}</h1>
      <div className="grid grid-cols-2 gap-3">
        <Stat label={t("student.nextClass")} value={next ? formatDateTime((next as { scheduled_start: string }).scheduled_start, locale) : "—"} hint={next ? undefined : t("student.noClass")} />
        <Stat label="🔥" value={t("student.streak", { count: held ?? 0 })} />
      </div>

      <Card>
        <SectionTitle>
          <CalendarClock className="mr-2 inline size-5 text-brand-600" aria-hidden="true" />
          {t("student.homeworkTitle")}
        </SectionTitle>
        {hw.length === 0 && <EmptyNote>{t("student.noHomework")}</EmptyNote>}
        <ul className="space-y-3">
          {hw.map((h) => (
            <li key={h.id} className="rounded-2xl bg-canvas p-3">
              <p className="font-semibold">{h.sessions.homework_text}</p>
              <p className="text-xs text-muted">{t("student.givenOn", { date: formatDate(h.sessions.scheduled_start, locale) })}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {h.completion !== "unmarked" ? (
                  <Badge tone={h.completion === "done" ? "success" : "warning"}>{t("student.teacherChecked", { status: t(`status.homework.${h.completion}`) })}</Badge>
                ) : h.student_done_at ? (
                  <Badge tone="success">
                    <CheckCircle2 className="mr-1 size-3.5" aria-hidden="true" />
                    {t("student.doneByMe")}
                  </Badge>
                ) : (
                  <form action={markHomeworkDone}>
                    <input type="hidden" name="homeworkId" value={h.id} />
                    <SubmitButton>{t("student.markDone")}</SubmitButton>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <SectionTitle>{t("student.marksTitle")}</SectionTitle>
        {points.length ? <ProgressChart points={points} label={t("student.marksTitle")} /> : <EmptyNote>{t("student.noMarks")}</EmptyNote>}
        <ul className="mt-3 space-y-1 text-sm">
          {testRows
            .filter((x) => x.type !== "baseline")
            .slice(-5)
            .reverse()
            .map((x, i) => (
              <li key={i}>
                {formatDate(x.taken_on, locale)} · {optionLabel(catalog.subjects, x.subject, locale)} · {Number(x.score)}/{Number(x.max_score)}
              </li>
            ))}
        </ul>
      </Card>
    </div>
  );
}
