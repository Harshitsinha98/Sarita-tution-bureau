import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Badge, Card, KeyValues, SectionTitle, inputClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { writeAudit } from "@/lib/audit";
import { requireArea } from "@/lib/auth/session";
import { decryptSecret } from "@/lib/crypto";
import { TEACHER_STATUSES, type TeacherStatus } from "@/lib/domain";
import { boardLabel, classLabel, formatDate, subjectsLabel } from "@/lib/format";
import { formatPaise } from "@/lib/money";
import { getPublicCatalog, localityLabel } from "@/lib/settings";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PayoutDetails } from "@/lib/validation/teacher";
import { teacherStatusTone as statusTone } from "@/lib/tones";
import { weekdayChoices } from "@/lib/weekdays";
import { markReferenceCalled, saveChecklist, saveTeachingModes, setTeacherStatus, verifyDocument } from "../actions";

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ showPayout?: string }> };

type TeacherRow = {
  id: string;
  status: TeacherStatus;
  status_reason: string | null;
  qualification: string | null;
  experience_years: number | null;
  subjects: string[];
  classes: string[];
  boards: string[];
  localities: string[];
  availability: Record<string, string[]>;
  rate_expected_paise: number | null;
  bank_or_upi_encrypted: string | null;
  bank_or_upi_last4: string | null;
  verification_checklist: { id_checked?: boolean; references_called?: boolean; interview_done?: boolean; notes?: string };
  police_verified: boolean;
  teaches_home: boolean;
  teaches_online: boolean;
  backup_online: boolean;
  agreement_version: string | null;
  agreement_accepted_at: string | null;
  profiles: { full_name: string | null; phone: string | null } | null;
};

export default async function TeacherDetail({ params, searchParams }: Props) {
  const { locale: raw, id } = await params;
  const locale = toLocale(raw);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const staff = await requireArea("admin", locale);
  const t = await getTranslations();
  const catalog = await getPublicCatalog();
  const supabase = await createSupabaseServerClient();

  const [{ data }, { data: docs }, { data: refs }] = await Promise.all([
    supabase
      .from("teachers")
      .select(
        "id, status, status_reason, qualification, experience_years, subjects, classes, boards, localities, availability, rate_expected_paise, bank_or_upi_encrypted, bank_or_upi_last4, verification_checklist, police_verified, teaches_home, teaches_online, backup_online, agreement_version, agreement_accepted_at, profiles(full_name, phone)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("teacher_documents").select("id, type, id_last4, verified_at, created_at").eq("teacher_id", id).order("created_at"),
    supabase.from("teacher_references").select("id, name, phone, called_at, notes").eq("teacher_id", id).order("created_at"),
  ]);
  if (!data) notFound();
  const teacher = data as unknown as TeacherRow;

  // Full payout details: admin only, on explicit request, audit-logged.
  let payoutText: string | null = null;
  let payoutError = false;
  if ((await searchParams).showPayout === "1" && staff.role === "admin" && teacher.bank_or_upi_encrypted) {
    try {
      await writeAudit({ actorId: staff.id, action: "payout_details_viewed", entityType: "teacher", entityId: teacher.id });
      const details = JSON.parse(decryptSecret(teacher.bank_or_upi_encrypted)) as PayoutDetails;
      payoutText =
        details.method === "upi"
          ? t("adminTeachers.payoutUpi", { id: details.upiId })
          : t("adminTeachers.payoutBank", { name: details.accountName, number: details.accountNumber, ifsc: details.ifsc });
    } catch {
      payoutError = true;
    }
  }

  const days = weekdayChoices(locale);
  const availability = days
    .filter((d) => teacher.availability?.[d.code]?.length)
    .map((d) => `${d.label}: ${teacher.availability[d.code]!.map((s) => t(`request.slot.${s}` as "request.slot.morning").split(" ")[0]).join(", ")}`)
    .join(" · ");
  const localities = teacher.localities
    .map((lid) => catalog.localities.find((l) => l.id === lid))
    .filter(Boolean)
    .map((l) => localityLabel(l!, locale))
    .join(", ");
  const check = teacher.verification_checklist ?? {};

  return (
    <div className="space-y-5">
      <Link href="/admin/teachers" className="text-sm font-semibold text-brand-700">
        {t("adminTeachers.back")}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{teacher.profiles?.full_name ?? "—"}</h1>
        <Badge tone={statusTone[teacher.status]}>{t(`status.teacher.${teacher.status}`)}</Badge>
      </div>
      {teacher.status_reason && <Alert tone="warning">{teacher.status_reason}</Alert>}

      <Card>
        <SectionTitle>{t("adminTeachers.profile")}</SectionTitle>
        <KeyValues
          items={[
            { label: t("adminTeachers.phone"), value: teacher.profiles?.phone ?? "—" },
            { label: t("adminTeachers.qualification"), value: teacher.qualification ?? "—" },
            { label: t("adminTeachers.experience"), value: t("adminTeachers.years", { count: teacher.experience_years ?? 0 }) },
            { label: t("adminTeachers.subjects"), value: subjectsLabel(catalog, teacher.subjects, locale) },
            { label: t("adminTeachers.classes"), value: teacher.classes.map((c) => classLabel(catalog, c, locale)).join(", ") },
            { label: t("adminTeachers.boards"), value: teacher.boards.map((b) => boardLabel(catalog, b, locale)).join(", ") },
            {
              label: t("mode.label"),
              value: [teacher.teaches_home && t("mode.home"), teacher.teaches_online && t("mode.online"), teacher.backup_online && t("adminTeachers.backupPool")]
                .filter(Boolean)
                .join(" · "),
            },
            { label: t("adminTeachers.localities"), value: localities || "—" },
            { label: t("adminTeachers.availability"), value: availability || "—" },
            { label: t("adminTeachers.rate"), value: teacher.rate_expected_paise ? formatPaise(teacher.rate_expected_paise, locale) : "—" },
            {
              label: t("adminTeachers.agreement"),
              value: teacher.agreement_version
                ? t("adminTeachers.agreementAccepted", { version: teacher.agreement_version, date: formatDate(teacher.agreement_accepted_at, locale) })
                : "—",
            },
            {
              label: t("adminTeachers.payout"),
              value: (
                <span className="flex flex-wrap items-center gap-2">
                  {payoutText ?? t("adminTeachers.payoutMasked", { last4: teacher.bank_or_upi_last4 ?? "????" })}
                  {!payoutText && staff.role === "admin" && teacher.bank_or_upi_encrypted && (
                    <Link href={`/admin/teachers/${teacher.id}?showPayout=1`} className="text-sm font-semibold text-brand-700 underline">
                      {t("adminTeachers.showPayout")}
                    </Link>
                  )}
                </span>
              ),
            },
          ]}
        />
        {payoutError && (
          <div className="mt-3">
            <Alert tone="danger">{t("adminTeachers.payoutError")}</Alert>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle>{t("adminTeachers.modesTitle")}</SectionTitle>
        <p className="-mt-2 mb-3 text-sm text-muted">{t("adminTeachers.modesHint")}</p>
        <form action={saveTeachingModes} className="space-y-2">
          <input type="hidden" name="teacherId" value={teacher.id} />
          {(
            [
              ["teachesHome", t("mode.home"), teacher.teaches_home],
              ["teachesOnline", t("mode.online"), teacher.teaches_online],
              ["backupOnline", t("adminTeachers.backupPool"), teacher.backup_online],
            ] as const
          ).map(([name, text, on]) => (
            <label key={name} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name={name} defaultChecked={on} className="size-5 accent-brand-600" />
              {text}
            </label>
          ))}
          <SubmitButton variant="secondary">{t("common.save")}</SubmitButton>
        </form>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>{t("adminTeachers.documents")}</SectionTitle>
          <p className="mb-3 text-sm text-muted">{t("adminTeachers.viewNote")}</p>
          {(docs ?? []).length === 0 && <p className="text-muted">{t("adminTeachers.noDocuments")}</p>}
          <ul className="space-y-3">
            {(docs ?? []).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{t(`pending.docType.${d.type as "photo"}`)}</p>
                  <p className="text-xs text-muted">
                    {d.id_last4 ? `${t("adminTeachers.idLast4", { last4: d.id_last4 })} · ` : ""}
                    {d.verified_at ? t("adminTeachers.verifiedOn", { date: formatDate(d.verified_at, locale) }) : formatDate(d.created_at, locale)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <a href={`/api/admin/documents/${d.id}`} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary", size: "md" })}>
                    <ExternalLink className="size-4" aria-hidden="true" />
                    {t("adminTeachers.viewDoc")}
                  </a>
                  {!d.verified_at && (
                    <form action={verifyDocument}>
                      <input type="hidden" name="documentId" value={d.id} />
                      <SubmitButton variant="ghost">{t("adminTeachers.markVerified")}</SubmitButton>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <SectionTitle>{t("adminTeachers.references")}</SectionTitle>
          <ul className="space-y-4">
            {(refs ?? []).map((r) => (
              <li key={r.id} className="space-y-2">
                <p className="font-semibold">
                  {r.name} ·{" "}
                  <a href={`tel:${r.phone}`} className="text-brand-700 underline">
                    {r.phone}
                  </a>
                </p>
                {r.called_at ? (
                  <p className="text-sm text-muted">
                    {t("adminTeachers.called", { date: formatDate(r.called_at, locale) })}
                    {r.notes ? ` · ${r.notes}` : ""}
                  </p>
                ) : (
                  <form action={markReferenceCalled} className="flex gap-2">
                    <input type="hidden" name="referenceId" value={r.id} />
                    <input name="notes" maxLength={1000} placeholder={t("adminTeachers.refNotes")} className={inputClass} />
                    <SubmitButton variant="secondary">{t("adminTeachers.markCalled")}</SubmitButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <SectionTitle>{t("adminTeachers.checklist")}</SectionTitle>
          <form action={saveChecklist} className="space-y-3">
            <input type="hidden" name="teacherId" value={teacher.id} />
            {[
              { name: "idChecked", label: t("adminTeachers.checkId"), on: check.id_checked },
              { name: "referencesCalled", label: t("adminTeachers.checkRefs"), on: check.references_called },
              { name: "interviewDone", label: t("adminTeachers.checkInterview"), on: check.interview_done },
              { name: "policeVerified", label: t("adminTeachers.checkPolice"), on: teacher.police_verified },
            ].map((item) => (
              <label key={item.name} className="flex min-h-11 items-center gap-3">
                <input type="checkbox" name={item.name} defaultChecked={Boolean(item.on)} className="size-5 accent-brand-600" />
                {item.label}
              </label>
            ))}
            <textarea name="notes" rows={3} maxLength={2000} defaultValue={check.notes ?? ""} placeholder={t("adminTeachers.checkNotes")} className={`${inputClass} py-3`} />
            <SubmitButton>{t("common.save")}</SubmitButton>
          </form>
        </Card>

        <Card>
          <SectionTitle>{t("adminTeachers.statusTitle")}</SectionTitle>
          <p className="mb-3 text-sm text-muted">{t("adminTeachers.approveHint")}</p>
          <form action={setTeacherStatus} className="space-y-3">
            <input type="hidden" name="teacherId" value={teacher.id} />
            <select name="status" defaultValue={teacher.status} className={inputClass} aria-label={t("adminTeachers.statusTitle")}>
              {TEACHER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`status.teacher.${s}`)}
                </option>
              ))}
            </select>
            <input name="reason" maxLength={500} placeholder={t("adminTeachers.statusReason")} className={inputClass} />
            <SubmitButton>{t("common.save")}</SubmitButton>
          </form>
        </Card>
      </div>
    </div>
  );
}
