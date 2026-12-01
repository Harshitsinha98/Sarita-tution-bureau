import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button-styles";
import { Badge, Card, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { settingNumber } from "@/lib/admin-settings";
import { formatPaise } from "@/lib/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDate } from "@/lib/time";
import { weekdayChoices } from "@/lib/weekdays";
import { enrollStudent } from "../../payments/actions";

type Props = {
  requestId: string;
  studentId: string;
  likedDemo: { id: string; teacher_id: string; teachers: { profiles: { full_name: string | null } } } | null;
  locale: string;
};

export async function EnrollmentSection({ requestId, likedDemo, locale }: Props) {
  const t = await getTranslations();
  const supabase = await createSupabaseServerClient();
  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, status, fee_paise_per_cycle, sessions_per_cycle, commission_pct, teachers(profiles(full_name))")
    .eq("request_id", requestId)
    .neq("status", "ended")
    .maybeSingle();

  if (assignment) {
    const a = assignment as unknown as { id: string; status: "active"; fee_paise_per_cycle: number; sessions_per_cycle: number; commission_pct: number; teachers: { profiles: { full_name: string | null } } };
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
            <input name="fee" type="number" inputMode="numeric" min={100} required defaultValue={2500} className={`${inputClass} mt-1`} />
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
