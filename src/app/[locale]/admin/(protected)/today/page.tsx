import { LifeBuoy, Phone, Video } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { settingNumber } from "@/lib/admin-settings";
import { formatTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addDays, istDate, istDayBounds, minutesAgoIso } from "@/lib/time";
import { assignSubstituteAction, generateSessionsAction, resolveSessionAction, setSessionModeAction } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

type TeacherRef = { id: string; teaches_home: boolean; teaches_online: boolean; profiles: { full_name: string | null; phone: string | null } | null };

type Row = {
  id: string;
  scheduled_start: string;
  scheduled_end: string;
  status: string;
  mode: "home" | "online";
  meeting_url: string | null;
  arrival_at: string | null;
  teacher_joined_at: string | null;
  parent_joined_at: string | null;
  is_late: boolean;
  parent_confirmation: "pending" | "confirmed" | "disputed" | "auto_confirmed";
  substitute: TeacherRef | null;
  assignments: {
    mode: "home" | "online" | "hybrid";
    meeting_url: string | null;
    students: { first_name: string } | null;
    teachers: TeacherRef | null;
  } | null;
};

type BackupTeacher = { id: string; backup_online: boolean; rating_avg: number | null; profiles: { full_name: string | null } | null };

export default async function TodayPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const today = istDate();
  const { start } = istDayBounds(today);
  const { end } = istDayBounds(addDays(today, 1));
  const [{ data }, { data: backupData }, noShowMin] = await Promise.all([
    supabase
      .from("sessions")
      .select(
        "id, scheduled_start, scheduled_end, status, mode, meeting_url, arrival_at, teacher_joined_at, parent_joined_at, is_late, parent_confirmation, " +
          "substitute:teachers!sessions_substitute_teacher_id_fkey(id, teaches_home, teaches_online, profiles(full_name, phone)), " +
          "assignments(mode, meeting_url, students(first_name), teachers(id, teaches_home, teaches_online, profiles(full_name, phone)))",
      )
      .gte("scheduled_start", start.toISOString())
      .lt("scheduled_start", end.toISOString())
      .order("scheduled_start"),
    supabase
      .from("teachers")
      .select("id, backup_online, rating_avg, profiles(full_name)")
      .eq("status", "approved")
      .eq("teaches_online", true)
      .order("backup_online", { ascending: false })
      .order("rating_avg", { ascending: false, nullsFirst: false })
      .limit(50),
    settingNumber("no_show_alert_min", 30),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const backups = (backupData ?? []) as unknown as BackupTeacher[];
  const overdueBefore = minutesAgoIso(noShowMin);
  const nowIso = new Date().toISOString();
  const todayRows = rows.filter((r) => istDate(new Date(r.scheduled_start)) === today);
  const tomorrowRows = rows.filter((r) => istDate(new Date(r.scheduled_start)) !== today);

  const card = (s: Row) => {
    const unmarked = s.status === "scheduled" && !s.arrival_at && s.scheduled_start < overdueBefore;
    const main = s.assignments?.teachers ?? null;
    const teaching = s.substitute ?? main;
    const changeable = s.status === "scheduled" && s.scheduled_end > nowIso;
    const hasAssignmentLink = Boolean(s.assignments?.meeting_url);
    const backupChoices = backups.filter((b) => b.id !== main?.id);
    return (
      <li key={s.id}>
        <Card className={unmarked ? "ring-2 ring-danger" : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">
              {formatTime(s.scheduled_start, locale)} · {s.assignments?.students?.first_name} · {teaching?.profiles?.full_name}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {unmarked && <Badge tone="danger">{t("ops.today.unmarked")}</Badge>}
              {s.is_late && <Badge tone="warning">{t("ops.today.late")}</Badge>}
              <Badge tone={s.mode === "online" ? "brand" : "neutral"}>
                {s.mode === "online" && <Video className="mr-1 inline size-3.5" aria-hidden="true" />}
                {t(`mode.${s.mode}`)}
              </Badge>
              {s.substitute && (
                <Badge tone="brand">
                  <LifeBuoy className="mr-1 inline size-3.5" aria-hidden="true" />
                  {t("ops.today.backupFor", { name: main?.profiles?.full_name ?? "—" })}
                </Badge>
              )}
              <Badge tone={s.status === "held" ? "success" : "neutral"}>{t(`status.session.${s.status as "held"}`)}</Badge>
              <Badge tone={s.parent_confirmation === "disputed" ? "danger" : "neutral"}>{t(`status.confirmation.${s.parent_confirmation}`)}</Badge>
            </div>
          </div>
          <p className="text-sm text-muted">
            {s.arrival_at && t(s.mode === "online" ? "tp.today.joinedAt" : "tp.today.arrivedAt", { time: formatTime(s.arrival_at, locale) })}
            {s.mode === "online" && s.parent_joined_at && ` · ${t("ops.today.parentJoined", { time: formatTime(s.parent_joined_at, locale) })}`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {teaching?.profiles?.phone && (
              <a href={`tel:${teaching.profiles.phone}`} className="inline-flex min-h-11 items-center gap-1 rounded-2xl px-3 font-semibold text-brand-700 ring-1 ring-line">
                <Phone className="size-4" aria-hidden="true" />
                {t("ops.today.callTeacher")}
              </a>
            )}
            <form action={resolveSessionAction} className="flex gap-2">
              <input type="hidden" name="sessionId" value={s.id} />
              <select name="status" defaultValue={s.status === "scheduled" ? "held" : s.status} className={inputClass} aria-label={t("ops.today.resolve")}>
                {(["held", "teacher_absent", "student_absent", "rescheduled", "cancelled"] as const).map((x) => (
                  <option key={x} value={x}>
                    {t(`status.session.${x}`)}
                  </option>
                ))}
              </select>
              <SubmitButton variant="secondary">{t("ops.today.resolve")}</SubmitButton>
            </form>
          </div>

          {changeable && (
            <details className="mt-3 rounded-2xl bg-canvas p-3" open={unmarked}>
              <summary className="cursor-pointer font-semibold text-brand-700">{t("ops.today.noMissTitle")}</summary>
              <p className="mt-1 text-xs text-muted">{t("ops.today.noMissHint")}</p>
              <form action={assignSubstituteAction} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input type="hidden" name="sessionId" value={s.id} />
                <select name="teacherId" defaultValue={s.substitute?.id ?? ""} required className={inputClass} aria-label={t("ops.today.backupTeacher")}>
                  <option value="" disabled>
                    {t("ops.today.chooseBackup")}
                  </option>
                  {s.substitute && <option value="none">{t("ops.today.removeBackup")}</option>}
                  {backupChoices.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.profiles?.full_name ?? "—"}
                      {b.backup_online ? ` · ${t("ops.today.inPool")}` : ""}
                    </option>
                  ))}
                </select>
                <input
                  name="meetingUrl"
                  type="url"
                  placeholder={hasAssignmentLink ? t("ops.today.linkOptional") : t("enroll.meetingUrlPlaceholder")}
                  aria-label={t("enroll.meetingUrl")}
                  className={inputClass}
                />
                <SubmitButton variant="secondary">{t("ops.today.assignBackup")}</SubmitButton>
              </form>
              {backupChoices.length === 0 && <p className="mt-1 text-xs text-muted">{t("ops.today.noBackups")}</p>}
              {!s.substitute && (
                <form action={setSessionModeAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                  <input type="hidden" name="sessionId" value={s.id} />
                  <input type="hidden" name="mode" value={s.mode === "online" ? "home" : "online"} />
                  {s.mode === "home" ? (
                    <input
                      name="meetingUrl"
                      type="url"
                      placeholder={hasAssignmentLink ? t("ops.today.linkOptional") : t("enroll.meetingUrlPlaceholder")}
                      aria-label={t("enroll.meetingUrl")}
                      className={inputClass}
                    />
                  ) : (
                    <span />
                  )}
                  <SubmitButton variant="ghost">{s.mode === "home" ? t("ops.today.moveOnline") : t("ops.today.moveHome")}</SubmitButton>
                </form>
              )}
            </details>
          )}
        </Card>
      </li>
    );
  };

  return (
    <>
      <PageTitle
        title={t("ops.today.title")}
        subtitle={t("ops.today.subtitle")}
        action={
          <form action={generateSessionsAction}>
            <SubmitButton variant="secondary">{t("ops.today.generate")}</SubmitButton>
          </form>
        }
      />
      {todayRows.length === 0 && <EmptyNote>{t("ops.today.empty")}</EmptyNote>}
      <ul className="space-y-3">{todayRows.map(card)}</ul>
      {tomorrowRows.length > 0 && (
        <>
          <SectionTitle className="mt-6">{t("tp.today.tomorrow")}</SectionTitle>
          <ul className="space-y-3">{tomorrowRows.map(card)}</ul>
        </>
      )}
    </>
  );
}
