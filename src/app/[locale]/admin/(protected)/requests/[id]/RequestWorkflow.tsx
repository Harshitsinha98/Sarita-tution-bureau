import { getTranslations } from "next-intl/server";
import { Badge, Card, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { settingNumber } from "@/lib/admin-settings";
import type { RequestMode, RequestStatus } from "@/lib/domain";
import { formatDateTime, optionLabel } from "@/lib/format";
import { suggestTeachers, type MatchReason, type MatchTeacher } from "@/lib/matching";
import { getPublicCatalog } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cancelOffer, markOfferAccepted, recordDemoOutcome, scheduleDemo, sendOffer } from "../workflow-actions";
import { EnrollmentSection } from "./EnrollmentSection";

type Props = { requestId: string; status: RequestStatus; studentId: string | null; locale: string };

type OfferRow = { id: string; teacher_id: string; status: "sent" | "accepted" | "declined" | "expired"; decline_reason: string | null; sent_at: string; teachers: { profiles: { full_name: string | null } } };
type DemoRow = { id: string; teacher_id: string; scheduled_at: string; outcome: "pending" | "liked" | "not_liked" | "no_show"; notes: string | null; baseline: { subject: string; score: number; max: number }[]; teachers: { profiles: { full_name: string | null } } };

export async function RequestWorkflow({ requestId, status, studentId, locale }: Props) {
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();

  const [{ data: request }, { data: offersData }, { data: demosData }] = await Promise.all([
    supabase.from("requests").select("subjects, locality_id, preferred_slots, mode, students(class, board)").eq("id", requestId).single(),
    supabase.from("offers").select("id, teacher_id, status, decline_reason, sent_at, teachers(profiles(full_name))").eq("request_id", requestId).order("sent_at", { ascending: false }),
    supabase.from("demos").select("id, teacher_id, scheduled_at, outcome, notes, baseline, teachers(profiles(full_name))").eq("request_id", requestId).order("scheduled_at", { ascending: false }),
  ]);
  const offers = (offersData ?? []) as unknown as OfferRow[];
  const demos = (demosData ?? []) as unknown as DemoRow[];
  const req = request as unknown as { subjects: string[]; locality_id: string | null; preferred_slots: string[]; mode: RequestMode; students: { class: string; board: string } | null } | null;
  const accepted = offers.filter((o) => o.status === "accepted");
  const liveTeacherIds = new Set(offers.filter((o) => o.status === "sent" || o.status === "accepted").map((o) => o.teacher_id));

  // Suggestions: only while no teacher has accepted.
  let suggestions: { teacherId: string; name: string; score: number; reasons: MatchReason[] }[] = [];
  if (req?.students && accepted.length === 0 && ["new", "matched", "at_risk"].includes(status)) {
    const { data: teachers } = await supabase
      .from("teachers")
      .select("id, status, subjects, classes, boards, localities, teaches_home, teaches_online, availability, rating_avg, rating_count, experience_years, profiles(full_name), assignments(status)")
      .eq("status", "approved")
      .contains("classes", [req.students.class])
      .contains("boards", [req.students.board])
      .limit(200);
    const rows = (teachers ?? []) as unknown as (Omit<MatchTeacher, "ratingAvg" | "ratingCount" | "experienceYears" | "activeStudents" | "teachesHome" | "teachesOnline"> & {
      teaches_home: boolean; teaches_online: boolean; rating_avg: number | null; rating_count: number; experience_years: number | null; profiles: { full_name: string | null }; assignments: { status: string }[];
    })[];
    const maxStudents = await settingNumber("max_students_per_teacher", 6);
    const names = new Map(rows.map((r) => [r.id, r.profiles?.full_name ?? "—"]));
    suggestions = suggestTeachers(
      { subjects: req.subjects, classCode: req.students.class, board: req.students.board, localityId: req.locality_id, slots: req.preferred_slots ?? [], mode: req.mode ?? "home" },
      rows
        .filter((r) => !liveTeacherIds.has(r.id))
        .map((r) => ({
          ...r,
          teachesHome: r.teaches_home,
          teachesOnline: r.teaches_online,
          ratingAvg: r.rating_avg === null ? null : Number(r.rating_avg),
          ratingCount: r.rating_count,
          experienceYears: r.experience_years,
          activeStudents: r.assignments.filter((a) => a.status === "active" || a.status === "pending_payment").length,
        })),
      maxStudents,
    ).map((s) => ({ ...s, name: names.get(s.teacherId) ?? "—" }));
  }

  const reasonText = (r: MatchReason) => {
    switch (r.code) {
      case "time_match":
        return t("workflow.reason.time_match", { matched: r.matched, wanted: r.wanted });
      case "subjects":
        return t("workflow.reason.subjects", { covered: r.covered, wanted: r.wanted });
      case "rating":
        return t("workflow.reason.rating", { value: r.value.toFixed(1), count: r.count });
      case "load":
        return t("workflow.reason.load", { students: r.students, max: r.max });
      case "experience":
        return t("workflow.reason.experience", { years: r.years });
      default:
        return t(`workflow.reason.${r.code}`);
    }
  };
  const pendingDemo = demos.find((d) => d.outcome === "pending");
  const likedDemo = demos.find((d) => d.outcome === "liked");
  const demoSubjects = (req?.subjects ?? []).filter((s) => s !== "all");
  const baselineSubjects = demoSubjects.length ? demoSubjects : ["maths", "science", "english"];

  return (
    <div className="space-y-4">
      {suggestions.length > 0 || (accepted.length === 0 && ["new", "matched", "at_risk"].includes(status)) ? (
        <Card>
          <SectionTitle>{t("workflow.matchTitle")}</SectionTitle>
          <p className="-mt-2 mb-3 text-sm text-muted">{t("workflow.matchHint")}</p>
          {suggestions.length === 0 && <p className="text-muted">{t("workflow.noMatch")}</p>}
          <ul className="space-y-3">
            {suggestions.map((s) => (
              <li key={s.teacherId} className="rounded-2xl bg-canvas p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/admin/teachers/${s.teacherId}`} className="font-bold underline-offset-4 hover:underline">
                    {s.name}
                  </Link>
                  <Badge tone="brand">{t("workflow.score", { score: s.score })}</Badge>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {s.reasons.map((r, i) => (
                    <Badge key={i} tone={r.code === "full" || r.code === "other_area" ? "warning" : "neutral"}>
                      {reasonText(r)}
                    </Badge>
                  ))}
                </div>
                <form action={sendOffer} className="mt-3">
                  <input type="hidden" name="requestId" value={requestId} />
                  <input type="hidden" name="teacherId" value={s.teacherId} />
                  <input type="hidden" name="score" value={s.score} />
                  <input type="hidden" name="reasons" value={JSON.stringify(s.reasons)} />
                  <SubmitButton size="md">{t("workflow.sendOffer")}</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {offers.length > 0 && (
        <Card>
          <SectionTitle>{t("workflow.offersTitle")}</SectionTitle>
          <ul className="space-y-3">
            {offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{o.teachers?.profiles?.full_name ?? "—"}</p>
                  <p className="text-xs text-muted">
                    {formatDateTime(o.sent_at, locale)}
                    {o.decline_reason ? ` · ${t("workflow.declineReason", { reason: o.decline_reason })}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={o.status === "accepted" ? "success" : o.status === "sent" ? "warning" : "neutral"}>{t(`status.offer.${o.status}`)}</Badge>
                  {o.status === "sent" && (
                    <form action={markOfferAccepted}>
                      <input type="hidden" name="offerId" value={o.id} />
                      <input type="hidden" name="requestId" value={requestId} />
                      <SubmitButton variant="secondary">{t("workflow.markAccepted")}</SubmitButton>
                    </form>
                  )}
                  {(o.status === "sent" || o.status === "accepted") && (
                    <form action={cancelOffer}>
                      <input type="hidden" name="offerId" value={o.id} />
                      <SubmitButton variant="ghost" confirm={t("workflow.cancelOffer")}>
                        {t("workflow.cancelOffer")}
                      </SubmitButton>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <SectionTitle>{t("workflow.demoTitle")}</SectionTitle>
        {demos.map((d) => (
          <div key={d.id} className="mb-4 rounded-2xl bg-canvas p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{t("workflow.demoWith", { teacher: d.teachers?.profiles?.full_name ?? "—", when: formatDateTime(d.scheduled_at, locale) })}</p>
              <Badge tone={d.outcome === "liked" ? "success" : d.outcome === "pending" ? "warning" : "neutral"}>{t(`status.demo.${d.outcome}`)}</Badge>
            </div>
            {d.baseline.length > 0 && (
              <p className="mt-1 text-sm text-muted">
                {t("workflow.baselineSaved", { list: d.baseline.map((b) => `${optionLabel(catalog.subjects, b.subject, locale)} ${b.score}/${b.max}`).join(", ") })}
              </p>
            )}
            {d.outcome === "pending" && (
              <form action={recordDemoOutcome} className="mt-3 space-y-3">
                <input type="hidden" name="demoId" value={d.id} />
                <input type="hidden" name="requestId" value={requestId} />
                <label className="block text-sm font-semibold">
                  {t("workflow.outcome")}
                  <select name="outcome" defaultValue="liked" className={`${inputClass} mt-1`}>
                    {(["liked", "not_liked", "no_show"] as const).map((o) => (
                      <option key={o} value={o}>
                        {t(`status.demo.${o}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <p className="text-sm font-semibold">{t("workflow.baselineTitle")}</p>
                  <p className="mb-2 text-xs text-muted">{t("workflow.baselineHint")}</p>
                  {baselineSubjects.map((subject) => (
                    <div key={subject} className="mb-2 grid grid-cols-[1fr_5rem_5rem] items-center gap-2">
                      <input type="hidden" name="subject[]" value={subject} />
                      <span className="text-sm">{optionLabel(catalog.subjects, subject, locale)}</span>
                      <input name="score[]" type="number" inputMode="decimal" min={0} step="0.5" placeholder={t("workflow.scoreLabel")} aria-label={t("workflow.scoreLabel")} className={inputClass} />
                      <input name="max[]" type="number" inputMode="decimal" min={1} step="0.5" defaultValue={20} aria-label={t("workflow.maxLabel")} className={inputClass} />
                    </div>
                  ))}
                </div>
                <textarea name="notes" rows={2} maxLength={2000} placeholder={t("workflow.demoNotes")} className={`${inputClass} py-3`} />
                <SubmitButton>{t("workflow.saveOutcome")}</SubmitButton>
              </form>
            )}
          </div>
        ))}
        {!pendingDemo &&
          (accepted.length === 0 ? (
            demos.length === 0 && <p className="text-muted">{t("workflow.demoNeedsOffer")}</p>
          ) : (
            <form action={scheduleDemo} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="requestId" value={requestId} />
              <label className="block text-sm font-semibold">
                {t("workflow.demoWhen")}
                <select name="teacherId" className={`${inputClass} mt-1`} aria-label={t("adminTeachers.title")}>
                  {accepted.map((o) => (
                    <option key={o.id} value={o.teacher_id}>
                      {o.teachers?.profiles?.full_name ?? "—"}
                    </option>
                  ))}
                </select>
              </label>
              <input name="scheduledAt" type="datetime-local" required className={`${inputClass} w-auto`} aria-label={t("workflow.demoWhen")} />
              <SubmitButton>{t("workflow.scheduleDemo")}</SubmitButton>
            </form>
          ))}
      </Card>

      {studentId && <EnrollmentSection requestId={requestId} studentId={studentId} likedDemo={likedDemo ?? null} requestMode={req?.mode ?? "home"} locale={locale} />}
    </div>
  );
}
