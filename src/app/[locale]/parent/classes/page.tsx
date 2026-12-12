import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, SectionTitle, inputClass, type Tone } from "@/components/ui/primitives";
import { JoinClassButton } from "@/components/JoinClassButton";
import { JoinNotice } from "@/components/JoinNotice";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { getPathname } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { DEFAULT_RESCHEDULE_NOTICE_HOURS } from "@/lib/config";
import { DISPUTE_REASONS } from "@/lib/domain";
import { formatDateTime, formatTime } from "@/lib/format";
import { loadParentAssignments } from "@/lib/parent-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { windowAroundNow } from "@/lib/time";
import { cancelSessionAction, confirmSessionAction } from "../actions";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ join?: string }> };

type Row = {
  id: string;
  assignment_id: string;
  scheduled_start: string;
  status: string;
  is_late: boolean;
  arrival_at: string | null;
  topic_text: string | null;
  homework_text: string | null;
  parent_confirmation: "pending" | "confirmed" | "disputed" | "auto_confirmed";
  scheduled_end: string;
  mode: "home" | "online";
  substitute_teacher_id: string | null;
};

const statusTone: Record<string, Tone> = { held: "success", teacher_absent: "danger", student_absent: "warning", scheduled: "neutral", rescheduled: "neutral", cancelled: "neutral" };

export default async function ParentClasses({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  const joinError = (await searchParams).join;
  const back = getPathname({ href: "/parent/classes", locale });
  const t = await getTranslations();
  const assignments = await loadParentAssignments();
  const names = new Map(assignments.map((a) => [a.assignment_id, a.child_first_name]));
  const supabase = await createSupabaseServerClient();
  const { from, to } = windowAroundNow(45, 14);
  const { data } = assignments.length
    ? await supabase
        .from("sessions")
        .select("id, assignment_id, scheduled_start, scheduled_end, status, mode, substitute_teacher_id, is_late, arrival_at, topic_text, homework_text, parent_confirmation")
        .in("assignment_id", assignments.map((a) => a.assignment_id))
        .gte("scheduled_start", from)
        .lte("scheduled_start", to)
        .order("scheduled_start", { ascending: false })
        .limit(200)
    : { data: [] };
  const rows = (data ?? []) as Row[];
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const joinable = (r: Row) =>
    r.mode === "online" &&
    (r.status === "scheduled" || r.status === "held") &&
    Date.parse(r.scheduled_start) - 15 * 60_000 <= nowMs &&
    nowMs <= Date.parse(r.scheduled_end) + 30 * 60_000;
  const tags = (r: Row) => (
    <>
      {r.mode === "online" && <Badge tone="brand">{t("mode.online")}</Badge>}
      {r.substitute_teacher_id && <Badge tone="brand">{t("parent.classes.backupTeacher")}</Badge>}
    </>
  );
  const upcoming = rows.filter((r) => r.scheduled_start > nowIso).reverse();
  const past = rows.filter((r) => r.scheduled_start <= nowIso);

  return (
    <div className="space-y-6">
      <PageTitle title={t("parent.classes.title")} />
      <JoinNotice code={joinError} />
      {rows.length === 0 && <EmptyNote>{t("parent.classes.empty")}</EmptyNote>}

      {upcoming.length > 0 && (
        <section>
          <SectionTitle>{t("parent.classes.upcoming")}</SectionTitle>
          <ul className="space-y-2">
            {upcoming.slice(0, 8).map((s) => (
              <li key={s.id}>
                <Card className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                    {formatDateTime(s.scheduled_start, locale)} · {names.get(s.assignment_id)} {tags(s)}
                  </span>
                  {joinable(s) ? (
                    <JoinClassButton sessionId={s.id} back={back} label={t("parent.child.joinClass")} full={false} />
                  ) : s.status === "scheduled" ? (
                    <form action={cancelSessionAction}>
                      <input type="hidden" name="sessionId" value={s.id} />
                      <SubmitButton variant="ghost" confirm={t("parent.classes.cancelConfirm", { hours: DEFAULT_RESCHEDULE_NOTICE_HOURS })}>
                        {t("parent.classes.cancel")}
                      </SubmitButton>
                    </form>
                  ) : (
                    <Badge>{t(`status.session.${s.status as "held"}`)}</Badge>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {past.length > 0 && (
        <section>
          <SectionTitle>{t("parent.classes.past")}</SectionTitle>
          <ol className="space-y-3">
            {past.map((s) => (
              <li key={s.id}>
                <Card className="p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex flex-wrap items-center gap-1.5 font-bold">
                      {formatDateTime(s.scheduled_start, locale)} · {names.get(s.assignment_id)} {tags(s)}
                    </p>
                    <Badge tone={statusTone[s.status] ?? "neutral"}>{t(`status.session.${s.status as "held"}`)}</Badge>
                  </div>
                  {joinable(s) && (
                    <div className="mt-2">
                      <JoinClassButton sessionId={s.id} back={back} label={t("parent.child.joinClass")} full={false} />
                    </div>
                  )}
                  {s.status === "held" && (
                    <p className="mt-1 text-sm">
                      {s.is_late ? (
                        <span className="font-semibold text-danger">{t("parent.classes.late", { time: formatTime(s.arrival_at, locale) })}</span>
                      ) : (
                        <span className="font-semibold text-success">{t("parent.classes.onTime")}</span>
                      )}
                    </p>
                  )}
                  {s.topic_text && <p className="text-sm">{t("parent.classes.topic", { topic: s.topic_text })}</p>}
                  {s.homework_text && <p className="text-sm text-muted">{t("parent.classes.homework", { text: s.homework_text })}</p>}

                  {s.parent_confirmation === "pending" && s.status !== "rescheduled" && s.status !== "cancelled" ? (
                    <div className="mt-3 space-y-2">
                      <p className="text-sm font-semibold">{t("parent.classes.confirmQ")}</p>
                      <div className="flex flex-wrap gap-2">
                        <form action={confirmSessionAction}>
                          <input type="hidden" name="sessionId" value={s.id} />
                          <input type="hidden" name="answer" value="yes" />
                          <SubmitButton>{t("parent.classes.yes")}</SubmitButton>
                        </form>
                        <form action={confirmSessionAction} className="flex gap-2">
                          <input type="hidden" name="sessionId" value={s.id} />
                          <input type="hidden" name="answer" value="no" />
                          <select name="reason" className={inputClass} aria-label={t("parent.classes.disputeReason")}>
                            {DISPUTE_REASONS.map((r) => (
                              <option key={r} value={r}>
                                {t(`confirmPage.reason.${r}`)}
                              </option>
                            ))}
                          </select>
                          <SubmitButton variant="secondary">{t("parent.classes.no")}</SubmitButton>
                        </form>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-muted">{t(`status.confirmation.${s.parent_confirmation}`)}</p>
                  )}
                </Card>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
