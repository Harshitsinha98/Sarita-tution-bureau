import { BadgeCheck, BookOpenCheck, CalendarClock, HandCoins, ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ProgressChart } from "@/components/charts/ProgressChart";
import { EmptyState } from "@/components/EmptyState";
import { JoinClassButton } from "@/components/JoinClassButton";
import { JoinNotice } from "@/components/JoinNotice";
import { TeacherCard } from "@/components/parent/TeacherCard";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Badge, Card, SectionTitle, Stat } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link, getPathname } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { payablePaise } from "@/lib/billing";
import { classLabel, formatDate, formatDateTime, subjectsLabel } from "@/lib/format";
import { computeMetrics, progressPoints, type MetricAssessment } from "@/lib/metrics";
import { feeSplit, formatPaise } from "@/lib/money";
import { loadParentAssignments } from "@/lib/parent-data";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDate, istToUtc } from "@/lib/time";
import { payCycleAction } from "./actions";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ join?: string }> };

/** Online classes can be opened from a little before the start until shortly after the end. */
const JOIN_BEFORE_MS = 15 * 60_000;
const JOIN_AFTER_MS = 30 * 60_000;

export default async function ParentHome({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  const joinError = (await searchParams).join;
  const profile = await requireArea("parent", locale);
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();
  const assignments = (await loadParentAssignments()).filter((a) => a.status !== "ended");
  const ids = assignments.map((a) => a.assignment_id);
  const monthStart = istToUtc(`${istDate().slice(0, 7)}-01`, "00:00").toISOString();
  const nowIso = new Date().toISOString();

  const [{ data: sessions }, { data: homework }, { data: assessments }, { data: cycles }, { data: demos }, { data: requests }] = await Promise.all([
    ids.length
      ? supabase.from("sessions").select("id, assignment_id, status, is_late, scheduled_start, scheduled_end, topic_text, mode").in("assignment_id", ids).gte("scheduled_start", monthStart).order("scheduled_start")
      : Promise.resolve({ data: [] }),
    ids.length
      ? supabase.from("homework").select("completion, sessions!inner(assignment_id, scheduled_start)").in("sessions.assignment_id", ids).gte("sessions.scheduled_start", monthStart)
      : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("assessments").select("assignment_id, type, subject, score, max_score, taken_on, source").in("assignment_id", ids) : Promise.resolve({ data: [] }),
    ids.length
      ? supabase.from("billing_cycles").select("id, assignment_id, amount_paise, credit_applied_paise, tax_paise, status").in("assignment_id", ids).in("status", ["due", "overdue"])
      : Promise.resolve({ data: [] }),
    supabase.rpc("parent_demo_cards"),
    supabase.from("requests").select("id, status, created_at, students(first_name)").order("created_at", { ascending: false }).limit(5),
  ]);

  const sessionRows = (sessions ?? []) as {
    id: string;
    assignment_id: string;
    status: string;
    is_late: boolean;
    scheduled_start: string;
    scheduled_end: string;
    topic_text: string | null;
    mode: "home" | "online";
  }[];
  const nowMs = Date.now();
  const joinable = (s: (typeof sessionRows)[number]) =>
    s.mode === "online" &&
    (s.status === "scheduled" || s.status === "held") &&
    Date.parse(s.scheduled_start) - JOIN_BEFORE_MS <= nowMs &&
    nowMs <= Date.parse(s.scheduled_end) + JOIN_AFTER_MS;
  const back = getPathname({ href: "/parent", locale });
  const homeworkRows = (homework ?? []) as unknown as { completion: "done"; sessions: { assignment_id: string } }[];
  const assessmentRows = (assessments ?? []) as (MetricAssessment & { assignment_id: string })[];
  const cycleRows = (cycles ?? []) as { id: string; assignment_id: string; amount_paise: number; credit_applied_paise: number; tax_paise: number; status: string }[];
  const demoRows = ((demos ?? []) as {
    demo_id: string; scheduled_at: string; outcome: "pending"; child_first_name: string; teacher_id: string; teacher_name: string; qualification: string | null; experience_years: number | null; rating_avg: number | null; rating_count: number; has_photo: boolean; police_verified: boolean;
  }[]).filter((d) => d.outcome === "pending");
  const requestRows = (requests ?? []) as unknown as { id: string; status: "new"; students: { first_name: string } | null }[];
  const dateLabel = (d: string) => formatDate(d, locale).split(" ").slice(0, 2).join(" ");

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{profile.fullName ? t("parent.greeting", { name: profile.fullName }) : t("parent.greetingNoName")}</h1>
      <JoinNotice code={joinError} />

      {demoRows.map((d) => (
        <Card key={d.demo_id} className="ring-brand-200">
          <p className="mb-3 flex items-center gap-2 font-bold text-brand-700">
            <CalendarClock className="size-5" aria-hidden="true" />
            {t("parent.demoCard.title")} · {d.child_first_name} · {formatDateTime(d.scheduled_at, locale)}
          </p>
          <TeacherCard teacherId={d.teacher_id} name={d.teacher_name} qualification={d.qualification} experienceYears={d.experience_years} ratingAvg={d.rating_avg} ratingCount={d.rating_count} hasPhoto={d.has_photo} policeVerified={d.police_verified} />
        </Card>
      ))}

      {assignments.map((a) => {
        const mySessions = sessionRows.filter((s) => s.assignment_id === a.assignment_id);
        const myTests = assessmentRows.filter((x) => x.assignment_id === a.assignment_id);
        const metrics = computeMetrics({
          sessions: mySessions,
          homework: homeworkRows.filter((h) => h.sessions.assignment_id === a.assignment_id),
          assessments: myTests,
        });
        const next = mySessions.find((s) => s.scheduled_start > nowIso && s.status === "scheduled");
        const liveOnline = mySessions.find(joinable);
        const split = feeSplit(a.fee_paise_per_cycle, Number(a.commission_pct));
        const due = cycleRows.find((c) => c.assignment_id === a.assignment_id);
        const inGuarantee = a.guarantee_ends_at && a.guarantee_ends_at > nowIso;
        const points = progressPoints(myTests, dateLabel, t("parent.child.baseline"));
        const latestTest = metrics.latest_pct;
        return (
          <section key={a.assignment_id} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold">
                {a.child_first_name} · {classLabel(catalog, a.class, locale)}
              </h2>
              <Badge tone={a.status === "active" ? "success" : "warning"}>{t(`status.assignment.${a.status}`)}</Badge>
              <Badge tone="neutral">{t(`mode.${a.mode ?? "home"}`)}</Badge>
            </div>
            <p className="-mt-2 text-sm text-muted">{subjectsLabel(catalog, a.subjects, locale)}</p>

            {due && (
              <Card className="flex flex-wrap items-center justify-between gap-3 bg-marigold-50 ring-marigold-100">
                <div>
                  <p className="font-bold">{t("parent.child.feeDue", { amount: formatPaise(payablePaise(due), locale) })}</p>
                  {a.status === "pending_payment" && <p className="text-sm text-muted">{t("parent.child.awaitingPayment")}</p>}
                </div>
                <form action={payCycleAction}>
                  <input type="hidden" name="cycleId" value={due.id} />
                  <SubmitButton>{t("parent.child.payNow")}</SubmitButton>
                </form>
              </Card>
            )}

            {liveOnline && (
              <Card className="space-y-2 ring-brand-200">
                <p className="font-bold">{t("parent.child.onlineNow", { time: formatDateTime(liveOnline.scheduled_start, locale) })}</p>
                <JoinClassButton sessionId={liveOnline.id} back={back} label={t("parent.child.joinClass")} />
              </Card>
            )}

            <Card>
              <TeacherCard teacherId={a.teacher_id} name={a.teacher_name} qualification={a.qualification} experienceYears={a.experience_years} ratingAvg={a.rating_avg} ratingCount={a.rating_count} hasPhoto={a.has_photo} />
            </Card>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label={t("parent.child.nextClass")} value={next ? formatDateTime(next.scheduled_start, locale) : "—"} hint={next ? undefined : t("parent.child.noNext")} />
              <Stat label={t("parent.child.attendance")} value={metrics.attendance_pct === null ? "—" : `${metrics.attendance_pct}%`} />
              <Stat label={t("parent.child.homework")} value={metrics.homework_pct === null ? "—" : `${metrics.homework_pct}%`} />
              <Stat label={t("parent.child.latestScore")} value={latestTest === null ? "—" : `${latestTest}%`} />
            </div>

            <Card>
              <SectionTitle>{t("parent.child.progress")}</SectionTitle>
              {metrics.verified_scores && (
                <p className="-mt-2 mb-2 flex items-center gap-1 text-sm font-semibold text-success">
                  <BadgeCheck className="size-4" aria-hidden="true" />
                  {t("parent.child.verifiedScores")}
                </p>
              )}
              {points.length ? <ProgressChart points={points} label={t("parent.child.progress")} /> : <p className="text-muted">{t("parent.child.noTests")}</p>}
            </Card>

            <Card className="flex items-start gap-3">
              <HandCoins className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {t("parent.child.split", {
                    fee: formatPaise(a.fee_paise_per_cycle, locale),
                    teacher: formatPaise(split.teacherPaise, locale),
                    teacherPct: split.teacherPct,
                    sarita: formatPaise(split.saritaPaise, locale),
                  })}
                </p>
                <p className="text-sm text-muted">{t("parent.child.splitHint")}</p>
              </div>
            </Card>

            <Alert tone="success">
              <ShieldCheck className="mr-1 inline size-4" aria-hidden="true" />
              {inGuarantee ? t("parent.child.guarantee", { date: formatDate(a.guarantee_ends_at, locale) }) : t("parent.child.replaceAnytime")}{" "}
              <Link href="/parent/account#replace" className="font-bold underline">
                {t("parent.child.replace")}
              </Link>
            </Alert>
          </section>
        );
      })}

      {assignments.length === 0 && (
        <>
          {requestRows.length > 0 && (
            <Card>
              <SectionTitle>{t("parent.requestsTitle")}</SectionTitle>
              <ul className="space-y-2">
                {requestRows.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{r.students?.first_name}</span>
                    <Badge tone="brand">{t(`status.request.${r.status}`)}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {demoRows.length === 0 && <EmptyState icon={BookOpenCheck} title={t("parent.emptyTitle")} body={t("parent.emptyBody")} />}
          <Link href="/request" className={buttonClasses({ full: true })}>
            {t("parent.bookDemo")}
          </Link>
        </>
      )}
    </div>
  );
}
