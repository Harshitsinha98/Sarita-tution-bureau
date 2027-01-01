import { getTranslations } from "next-intl/server";
import { OfflineMarkSync, SessionCard, type TeacherSession } from "@/components/teacher/SessionCard";
import { TeacherPending } from "@/components/teacher/TeacherPending";
import { EmptyNote, PageTitle, SectionTitle } from "@/components/ui/primitives";
import { JoinNotice } from "@/components/JoinNotice";
import { getPathname, redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { classLabel, formatTime, subjectsLabel } from "@/lib/format";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOwnTeacher } from "@/lib/teacher";
import type { DocSummary } from "@/lib/teacher-onboarding";
import { addDays, istDate, istDayBounds } from "@/lib/time";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ join?: string }> };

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
  mode: "home" | "online";
  has_meeting_link: boolean;
  is_substitute: boolean;
  covered_by_backup: boolean;
};

export default async function TeacherToday({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  const joinError = (await searchParams).join;
  const profile = await requireArea("teacher", locale);
  const teacher = await getOwnTeacher(profile.id);
  const supabase = await createSupabaseServerClient();

  if (!teacher || teacher.status === "draft") return redirect({ href: "/teach/apply", locale });
  if (teacher.status !== "approved") {
    const { data: docs } = await supabase
      .from("teacher_documents")
      .select("id, type, review_status, review_note, created_at")
      .eq("teacher_id", teacher.id)
      .order("created_at", { ascending: false });
    return <TeacherPending status={teacher.status} documents={(docs ?? []) as DocSummary[]} />;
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
    mode: r.mode,
    hasMeetingLink: r.has_meeting_link,
    isSubstitute: r.is_substitute,
    coveredByBackup: r.covered_by_backup,
    joinBack: getPathname({ href: "/teacher", locale }),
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
      <JoinNotice code={joinError} />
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
                <span className="font-semibold">{formatTime(r.scheduled_start, locale)}</span> · {r.child_first_name} · {classLabel(catalog, r.class, locale)} ·{" "}
                {r.mode === "online" ? t("mode.online") : r.locality}
                {r.is_substitute ? ` · ${t("tp.today.backupClass")}` : ""}
                {r.covered_by_backup ? ` · ${t("tp.today.coveredShort")}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
