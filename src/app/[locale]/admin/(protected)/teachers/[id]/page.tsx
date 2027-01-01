import { DocPreview } from "@/components/admin/DocPreview";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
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
import {
  LEGACY_DOC_TYPES,
  ONBOARDING_DOC_TYPES,
  REQUIRED_DOCS,
  allRequiredApproved,
  latestByType,
  type DocSummary,
  type DocType,
} from "@/lib/teacher-onboarding";
import { teacherStatusTone as statusTone } from "@/lib/tones";
import { weekdayChoices } from "@/lib/weekdays";
import { markReferenceCalled, retryTeacherRefund, reviewDocument, saveChecklist, saveTeachingModes, setTeacherStatus } from "../actions";

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ showPayout?: string }> };

type TeacherRow = {
  id: string;
  status: TeacherStatus;
  status_reason: string | null;
  graduation_status: "completed" | "pursuing" | null;
  submitted_at: string | null;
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
        "id, status, status_reason, graduation_status, submitted_at, qualification, experience_years, subjects, classes, boards, localities, availability, rate_expected_paise, bank_or_upi_encrypted, bank_or_upi_last4, verification_checklist, police_verified, teaches_home, teaches_online, backup_online, agreement_version, agreement_accepted_at, profiles(full_name, phone)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("teacher_documents")
      .select("id, type, id_last4, storage_path, review_status, review_note, meta, deleted_at, created_at")
      .eq("teacher_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("teacher_references").select("id, name, phone, called_at, notes").eq("teacher_id", id).order("created_at"),
  ]);
  const { data: fees } = await supabase
    .from("teacher_fee_payments")
    .select("amount_paise, status, paid_at, refunded_at, created_at")
    .eq("teacher_id", id)
    .order("created_at", { ascending: false })
    .limit(5);
  const fee = (fees ?? []).find((f) => f.status !== "created") ?? null;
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
  const allDocs = (docs ?? []) as (DocSummary & { storage_path: string; id_last4: string | null; meta: { code?: string }; deleted_at: string | null })[];
  const { latest, multi } = latestByType(allDocs);
  type ReviewDoc = (typeof allDocs)[number];
  const reviewRows = [...ONBOARDING_DOC_TYPES, ...LEGACY_DOC_TYPES].flatMap<{ type: DocType; doc: ReviewDoc | undefined }>((type) => {
    if (type === "certificate" || type === "other") return ((multi.get(type) ?? []) as ReviewDoc[]).map((d) => ({ type, doc: d }));
    const d = latest.get(type) as ReviewDoc | undefined;
    return d || REQUIRED_DOCS.includes(type as never) ? [{ type, doc: d }] : [];
  });
  const readyToApprove = allRequiredApproved(allDocs);
  const kindOf = (path: string): "image" | "video" | "file" => (/\.(webm|mp4|mov)$/.test(path) ? "video" : /\.pdf$/.test(path) ? "file" : "image");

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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle>{t("docReview.title")}</SectionTitle>
          {teacher.submitted_at && <p className="-mt-3 text-sm text-muted">{t("docReview.submitted", { date: formatDate(teacher.submitted_at, locale) })}</p>}
        </div>
        <p className="-mt-1 mb-4 text-sm text-muted">{t("docReview.hint")}</p>
        <ul className="divide-y divide-line">
          {reviewRows.map(({ type, doc }, i) => (
            <li key={`${type}-${doc?.id ?? i}`} className="grid gap-3 py-4 md:grid-cols-[14rem_1fr_auto] md:items-start">
              <div>
                <p className="font-semibold">{t(`docTypes.${type}`)}</p>
                <p className="text-xs text-muted">
                  {doc ? formatDate(doc.created_at, locale) : t("docReview.state.missing")}
                  {type === "graduation" && teacher.graduation_status ? ` · ${t(`onboard.steps.graduation.${teacher.graduation_status}`)}` : ""}
                  {doc?.id_last4 ? ` · ${t("adminTeachers.idLast4", { last4: doc.id_last4 })}` : ""}
                </p>
                {doc && (
                  <Badge tone={doc.review_status === "approved" ? "success" : doc.review_status === "rejected" ? "danger" : "warning"} className="mt-1">
                    {t(`docReview.state.${doc.review_status}`)}
                  </Badge>
                )}
              </div>
              <div className="space-y-2">
                {doc && type === "liveness_video" && doc.meta?.code && (
                  <p className="text-sm">
                    {t("docReview.sayCode")} <span className="font-mono text-lg font-semibold tracking-[0.3em]">{doc.meta.code}</span>
                  </p>
                )}
                {doc && type === "liveness_video" && <p className="text-xs text-muted">{t("docReview.compareHint")}</p>}
                {doc && !doc.deleted_at && (
                  <DocPreview id={doc.id} kind={kindOf(doc.storage_path)} labels={{ show: t("docReview.show"), open: t("docReview.open") }} />
                )}
                {doc?.deleted_at && <p className="text-xs text-muted">{t("docReview.videoDeleted")}</p>}
                {doc?.review_status === "rejected" && doc.review_note && <p className="text-sm text-danger">{doc.review_note}</p>}
              </div>
              {doc && (
                <div className="flex flex-wrap gap-2 md:justify-end">
                  {doc.review_status !== "approved" && (
                    <form action={reviewDocument}>
                      <input type="hidden" name="documentId" value={doc.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <SubmitButton variant="secondary">{t("docReview.approve")}</SubmitButton>
                    </form>
                  )}
                  <form action={reviewDocument} className="flex gap-2">
                    <input type="hidden" name="documentId" value={doc.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <input name="note" required maxLength={300} placeholder={t("docReview.rejectReason")} className={`${inputClass} h-12 w-44`} />
                    <SubmitButton variant="ghost">{t("docReview.reject")}</SubmitButton>
                  </form>
                </div>
              )}
            </li>
          ))}
        </ul>
        {readyToApprove && teacher.status !== "approved" && (
          <form action={setTeacherStatus} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-green-50 p-4 ring-1 ring-green-100">
            <p className="text-sm font-medium text-green-700">{t("docReview.allApproved")}</p>
            <input type="hidden" name="teacherId" value={teacher.id} />
            <input type="hidden" name="status" value="approved" />
            <SubmitButton>{t("docReview.goLive")}</SubmitButton>
          </form>
        )}
      </Card>

      <Card>
        <SectionTitle>{t("docReview.feeTitle")}</SectionTitle>
        {fee ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              {formatPaise(fee.amount_paise as number, locale)} ·{" "}
              <Badge tone={fee.status === "paid" ? "success" : fee.status === "refunded" ? "neutral" : "danger"}>{t(`docReview.fee.${fee.status as "paid"}`)}</Badge>
              {fee.paid_at ? <span className="ml-2 text-sm text-muted">{formatDate(fee.paid_at as string, locale)}</span> : null}
            </p>
            {fee.status === "refund_failed" && staff.role === "admin" && (
              <form action={retryTeacherRefund}>
                <input type="hidden" name="teacherId" value={teacher.id} />
                <SubmitButton variant="secondary">{t("docReview.retryRefund")}</SubmitButton>
              </form>
            )}
          </div>
        ) : (
          <p className="text-muted">{teacher.status === "draft" ? t("docReview.fee.notYet") : t("docReview.fee.notCollected")}</p>
        )}
        <p className="mt-2 text-xs text-muted">{t("docReview.refundHint")}</p>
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
