import { Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge, Card, EmptyNote, PageTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { toLocale } from "@/i18n/routing";
import { settingNumber } from "@/lib/admin-settings";
import { formatTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDate, istDayBounds, minutesAgoIso } from "@/lib/time";
import { generateSessionsAction, resolveSessionAction } from "../ops-actions";

type Props = { params: Promise<{ locale: string }> };

type Row = {
  id: string;
  scheduled_start: string;
  status: string;
  arrival_at: string | null;
  is_late: boolean;
  parent_confirmation: "pending" | "confirmed" | "disputed" | "auto_confirmed";
  assignments: { students: { first_name: string } | null; teachers: { profiles: { full_name: string | null; phone: string | null } } | null } | null;
};

export default async function TodayPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const { start, end } = istDayBounds(istDate());
  const [{ data }, noShowMin] = await Promise.all([
    supabase
      .from("sessions")
      .select("id, scheduled_start, status, arrival_at, is_late, parent_confirmation, assignments(students(first_name), teachers(profiles(full_name, phone)))")
      .gte("scheduled_start", start.toISOString())
      .lt("scheduled_start", end.toISOString())
      .order("scheduled_start"),
    settingNumber("no_show_alert_min", 30),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const overdueBefore = minutesAgoIso(noShowMin);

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
      {rows.length === 0 && <EmptyNote>{t("ops.today.empty")}</EmptyNote>}
      <ul className="space-y-3">
        {rows.map((s) => {
          const unmarked = s.status === "scheduled" && !s.arrival_at && s.scheduled_start < overdueBefore;
          const teacher = s.assignments?.teachers?.profiles;
          return (
            <li key={s.id}>
              <Card className={unmarked ? "ring-2 ring-danger" : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">
                    {formatTime(s.scheduled_start, locale)} · {s.assignments?.students?.first_name} · {teacher?.full_name}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {unmarked && <Badge tone="danger">{t("ops.today.unmarked")}</Badge>}
                    {s.is_late && <Badge tone="warning">{t("ops.today.late")}</Badge>}
                    <Badge tone={s.status === "held" ? "success" : "neutral"}>{t(`status.session.${s.status as "held"}`)}</Badge>
                    <Badge tone={s.parent_confirmation === "disputed" ? "danger" : "neutral"}>{t(`status.confirmation.${s.parent_confirmation}`)}</Badge>
                  </div>
                </div>
                {s.arrival_at && <p className="text-sm text-muted">{t("tp.today.arrivedAt", { time: formatTime(s.arrival_at, locale) })}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {teacher?.phone && (
                    <a href={`tel:${teacher.phone}`} className="inline-flex min-h-11 items-center gap-1 rounded-2xl px-3 font-semibold text-brand-700 ring-1 ring-line">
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
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
