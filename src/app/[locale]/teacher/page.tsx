import { getTranslations } from "next-intl/server";
import { OfflineMarkSync, SessionCard, type TeacherSession } from "@/components/teacher/SessionCard";
import { TeacherPending } from "@/components/teacher/TeacherPending";
import { EmptyNote, PageTitle, SectionTitle } from "@/components/ui/primitives";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { classLabel, formatTime, subjectsLabel } from "@/lib/format";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOwnTeacher } from "@/lib/teacher";
import { addDays, istDate, istDayBounds } from "@/lib/time";

type Props = { params: Promise<{ locale: string }> };

type Row = {
  session_id: string;
  scheduled_start: string;
  status: string;
  arrival_at: string | null;
  is_late: boolean;
  child_first_name: string;
  class: string;
  board: string;
  subjects: string[];
  locality: string | null;
  address: string | null;
  prev_homework_text: string | null;
};

export default async function TeacherToday({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await requireArea("teacher", locale);
  const teacher = await getOwnTeacher(profile.id);
  const supabase = await createSupabaseServerClient();

  if (!teacher || teacher.status !== "approved") {
    const { data: docs } = teacher
      ? await supabase.from("teacher_documents").select("id, type, verified_at").eq("teacher_id", teacher.id).order("created_at")
      : { data: [] };
    return <TeacherPending status={teacher?.status ?? null} documents={(docs ?? []) as never} />;
  }

  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const today = istDate();
  const { start } = istDayBounds(today);
  const { end } = istDayBounds(addDays(today, 1));
  const [{ data }, { data: topics }] = await Promise.all([
    supabase.rpc("teacher_sessions", { p_from: start.toISOString(), p_to: end.toISOString() }),
    supabase.from("topics_catalog").select("id, subject, class, name_hi, name_en").limit(500),
  ]);
  const rows = (data ?? []) as Row[];
  const topicRows = (topics ?? []) as { id: string; subject: string; class: string; name_hi: string; name_en: string }[];

  const toCard = (r: Row): TeacherSession => ({
    sessionId: r.session_id,
    timeLabel: formatTime(r.scheduled_start, locale),
    status: r.status,
    arrivalLabel: r.arrival_at ? formatTime(r.arrival_at, locale) : null,
    isLate: r.is_late,
    child: r.child_first_name,
    classLabel: classLabel(catalog, r.class, locale),
    subjectsLabel: subjectsLabel(catalog, r.subjects, locale),
    locality: r.locality,
    address: r.address,
    prevHomework: r.prev_homework_text,
    topics: topicRows
      .filter((x) => x.class === r.class && (r.subjects.includes(x.subject) || r.subjects.includes("all")))
      .map((x) => ({ id: x.id, label: locale === "en" ? x.name_en : x.name_hi })),
  });
  const todayRows = rows.filter((r) => r.scheduled_start < end.toISOString() && istDate(new Date(r.scheduled_start)) === today);
  const tomorrowRows = rows.filter((r) => istDate(new Date(r.scheduled_start)) !== today);

  return (
    <div className="space-y-4">
      <PageTitle title={profile.fullName ? t("teacher.greeting", { name: profile.fullName }) : t("tp.today.title")} subtitle={t("tp.today.title")} />
      <OfflineMarkSync />
      {todayRows.length === 0 && <EmptyNote>{t("tp.today.empty")}</EmptyNote>}
      {todayRows.map((r) => (
        <SessionCard key={r.session_id} session={toCard(r)} />
      ))}
      {tomorrowRows.length > 0 && (
        <section>
          <SectionTitle className="mt-6">{t("tp.today.tomorrow")}</SectionTitle>
          <ul className="space-y-2">
            {tomorrowRows.map((r) => (
              <li key={r.session_id} className="rounded-2xl bg-white p-3 ring-1 ring-line">
                <span className="font-semibold">{formatTime(r.scheduled_start, locale)}</span> · {r.child_first_name} · {classLabel(catalog, r.class, locale)} · {r.locality}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
