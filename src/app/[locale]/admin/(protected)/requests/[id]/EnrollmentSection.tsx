import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button-styles";
import { Badge, Card, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { settingNumber } from "@/lib/admin-settings";
import type { AssignmentMode, RequestMode } from "@/lib/domain";
import { assignmentModesFor, defaultAssignmentMode, suggestedOnlineFeePaise } from "@/lib/modes";
import { formatPaise } from "@/lib/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDate } from "@/lib/time";
import { weekdayChoices } from "@/lib/weekdays";
import { enrollStudent, updateAssignmentMode } from "../../payments/actions";

type Props = {
  requestId: string;
  studentId: string;
  likedDemo: { id: string; teacher_id: string; teachers: { profiles: { full_name: string | null } } } | null;
  requestMode: RequestMode;
  locale: string;
};

const HOME_FEE_DEFAULT_PAISE = 250000;

export async function EnrollmentSection({ requestId, likedDemo, requestMode, locale }: Props) {
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, status, fee_paise_per_cycle, sessions_per_cycle, commission_pct, mode, meeting_url, teachers(teaches_home, teaches_online, profiles(full_name))")
    .eq("request_id", requestId)
    .neq("status", "ended")
    .maybeSingle();

  if (assignment) {
    const a = assignment as unknown as {
      id: string;
      status: "active";
      fee_paise_per_cycle: number;
      sessions_per_cycle: number;
      commission_pct: number;
      mode: AssignmentMode;
      meeting_url: string | null;
      teachers: { teaches_home: boolean; teaches_online: boolean; profiles: { full_name: string | null } };
    };
    const modes = assignmentModesFor({ teachesHome: a.teachers?.teaches_home ?? true, teachesOnline: a.teachers?.teaches_online ?? false });
    const perSession = Math.floor(a.fee_paise_per_cycle / a.sessions_per_cycle);
    const teacherMonthly = a.fee_paise_per_cycle - Math.round((a.fee_paise_per_cycle * Number(a.commission_pct)) / 100);
    return (
      <Card>
        <SectionTitle>{t("enroll.title")}</SectionTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={a.status === "active" ? "success" : "warning"}>{t(`status.assignment.${a.status}`)}</Badge>
          <span className="font-semibold">
            {a.teachers?.profiles?.full_name} · {formatPaise(a.fee_paise_per_cycle, locale === "en" ? "en" : "hi")}
            {t("common.perMonth")}
          </span>
        </div>
        <p className="mt-2 text-sm text-muted">
          {t("enroll.perSession", { amount: formatPaise(perSession, locale === "en" ? "en" : "hi") })} ·{" "}
          {t("enroll.teacherGets", { amount: formatPaise(teacherMonthly, locale === "en" ? "en" : "hi") })}
        </p>
        <Link href={`/admin/payments?assignment=${a.id}`} className={buttonClasses({ variant: "secondary", size: "md", className: "mt-3" })}>
          {t("enroll.viewPayments")}
        </Link>
        <form action={updateAssignmentMode} className="mt-4 space-y-2 border-t border-line pt-4">
          <input type="hidden" name="assignmentId" value={a.id} />
          <p className="text-sm font-semibold">
            {t("mode.label")}: {t(`mode.${a.mode}`)}
          </p>
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
            <select name="mode" defaultValue={a.mode} className={inputClass} aria-label={t("mode.label")}>
              {modes.map((m) => (
                <option key={m} value={m}>
                  {t(`mode.${m}`)}
                </option>
              ))}
            </select>
            <input name="meetingUrl" type="url" defaultValue={a.meeting_url ?? ""} placeholder={t("enroll.meetingUrlPlaceholder")} aria-label={t("enroll.meetingUrl")} className={inputClass} />
            <SubmitButton variant="secondary">{t("enroll.saveMode")}</SubmitButton>
          </div>
          <p className="text-xs text-muted">{t("enroll.meetingUrlHint")}</p>
        </form>
      </Card>
    );
  }

  if (!likedDemo) {
    return (
      <Card>
        <SectionTitle>{t("enroll.title")}</SectionTitle>
        <p className="text-muted">{t("enroll.needsDemo")}</p>
      </Card>
    );
  }

  const commission = await settingNumber("commission_pct", 15);
  const onlineDiscount = await settingNumber("online_fee_discount_pct", 20);
  const { data: teacherRow } = await supabase.from("teachers").select("teaches_home, teaches_online").eq("id", likedDemo.teacher_id).maybeSingle();
  const teacherModes = { teachesHome: teacherRow?.teaches_home ?? true, teachesOnline: teacherRow?.teaches_online ?? false };
  const modes = assignmentModesFor(teacherModes);
  const defaultMode = defaultAssignmentMode(requestMode, teacherModes);
  const onlineFee = suggestedOnlineFeePaise(HOME_FEE_DEFAULT_PAISE, onlineDiscount);
  const money = (p: number) => formatPaise(p, locale === "en" ? "en" : "hi");
  const today = istDate();
  return (
    <Card>
      <SectionTitle>{t("enroll.title")}</SectionTitle>
      <form action={enrollStudent} className="space-y-4">
        <input type="hidden" name="requestId" value={requestId} />
        <input type="hidden" name="teacherId" value={likedDemo.teacher_id} />
        <input type="hidden" name="demoId" value={likedDemo.id} />
        <p className="font-semibold">
          {t("enroll.teacher")}: {likedDemo.teachers?.profiles?.full_name}
        </p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <label className="text-sm font-semibold">
            {t("enroll.fee")}
            <input name="fee" type="number" inputMode="numeric" min={100} required defaultValue={(defaultMode === "online" ? onlineFee : HOME_FEE_DEFAULT_PAISE) / 100} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-sm font-semibold">
            {t("enroll.sessions")}
            <input name="sessions" type="number" inputMode="numeric" min={1} max={62} required defaultValue={12} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-sm font-semibold">
            {t("enroll.commission")}
            <input name="commission" type="number" inputMode="decimal" min={0} max={100} step="0.5" required defaultValue={commission} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-sm font-semibold">
            {t("enroll.startDate")}
            <input name="startDate" type="date" required defaultValue={today} className={`${inputClass} mt-1`} />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <label className="text-sm font-semibold">
            {t("mode.label")}
            <select name="mode" defaultValue={defaultMode} className={`${inputClass} mt-1`}>
              {modes.map((m) => (
                <option key={m} value={m}>
                  {t(`mode.${m}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            {t("enroll.meetingUrl")}
            <input name="meetingUrl" type="url" placeholder={t("enroll.meetingUrlPlaceholder")} className={`${inputClass} mt-1`} />
          </label>
        </div>
        <p className="-mt-2 text-xs text-muted">
          {t("enroll.meetingUrlHint")} {t("enroll.onlineFeeHint", { pct: onlineDiscount, home: money(HOME_FEE_DEFAULT_PAISE), online: money(onlineFee) })}
        </p>
        <fieldset>
          <legend className="text-sm font-semibold">{t("enroll.days")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {weekdayChoices(locale).map((d) => (
              <label key={d.code} className="flex min-h-11 items-center gap-2 rounded-full bg-canvas px-3 ring-1 ring-line">
                <input type="checkbox" name="days[]" value={d.code} className="size-4 accent-brand-600" defaultChecked={["1", "3", "5"].includes(d.code)} />
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">
            {t("enroll.startTime")}
            <input name="startTime" type="time" required defaultValue="17:00" className={`${inputClass} mt-1`} />
          </label>
          <label className="text-sm font-semibold">
            {t("enroll.minutes")}
            <input name="minutes" type="number" min={30} max={180} step={15} required defaultValue={60} className={`${inputClass} mt-1`} />
          </label>
        </div>
        <SubmitButton>{t("enroll.create")}</SubmitButton>
      </form>
    </Card>
  );
}
