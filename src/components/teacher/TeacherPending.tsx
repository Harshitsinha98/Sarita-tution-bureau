import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Badge, Card, SectionTitle } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import type { TeacherStatus } from "@/lib/domain";
import { ONBOARDING_DOC_TYPES, REQUIRED_DOCS, latestByType, type DocSummary, type DocType } from "@/lib/teacher-onboarding";
import { DocumentUploader } from "./DocumentUploader";

/** What a teacher sees after submitting the form, until an admin approves them. */
export async function TeacherPending({ status, documents }: { status: TeacherStatus; documents: DocSummary[] }) {
  const t = await getTranslations();
  const { latest, multi } = latestByType(documents);
  const rows = ONBOARDING_DOC_TYPES.flatMap<{ type: DocType; doc: DocSummary | undefined }>((type) => {
    if (type === "certificate") return (multi.get("certificate") ?? []).map((d) => ({ type, doc: d }));
    const doc = latest.get(type);
    return doc || REQUIRED_DOCS.includes(type) ? [{ type, doc }] : [];
  });
  const anyRejected = rows.some((r) => r.doc?.review_status === "rejected");
  const message = status === "approved" ? null : t(`pending.${status as "applied"}`);
  const closed = status === "rejected" || status === "blocked";

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">{t("pending.title")}</h1>
          <Badge tone={closed ? "danger" : "warning"}>{t(`status.teacher.${status}`)}</Badge>
        </div>
        {message && (
          <div className="mt-3">
            <Alert tone={closed ? "danger" : "brand"}>{message}</Alert>
          </div>
        )}
        {status === "rejected" && (
          <Link href="/teach/apply" className={buttonClasses({ variant: "secondary", size: "md", className: "mt-3" })}>
            {t("pending.applyNow")}
          </Link>
        )}
      </Card>

      {!closed && (
        <Card>
          <SectionTitle>{t("pending.docsTitle")}</SectionTitle>
          {anyRejected && (
            <div className="mb-4 space-y-3">
              <Alert tone="danger">{t("pending.fixNeeded")}</Alert>
              <Link href="/teach/apply" className={buttonClasses({ size: "md", full: true })}>
                {t("pending.fixNow")}
              </Link>
            </div>
          )}
          <ul className="divide-y divide-line">
            {rows.map(({ type, doc }, i) => (
              <li key={`${type}-${doc?.id ?? i}`} className="flex items-start justify-between gap-3 py-3">
                <span className="flex items-start gap-2">
                  {doc?.review_status === "approved" ? (
                    <CheckCircle2 className="mt-0.5 size-4 text-success" aria-hidden="true" />
                  ) : doc?.review_status === "rejected" ? (
                    <XCircle className="mt-0.5 size-4 text-danger" aria-hidden="true" />
                  ) : (
                    <Clock className="mt-0.5 size-4 text-muted" aria-hidden="true" />
                  )}
                  <span>
                    <span className="block">{t(`docTypes.${type}`)}</span>
                    {doc?.review_status === "rejected" && doc.review_note && <span className="block text-sm text-danger">{doc.review_note}</span>}
                  </span>
                </span>
                <Badge tone={doc?.review_status === "approved" ? "success" : doc?.review_status === "rejected" ? "danger" : "neutral"}>
                  {doc ? t(`docReview.state.${doc.review_status}`) : t("docReview.state.missing")}
                </Badge>
              </li>
            ))}
          </ul>
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-3 text-sm font-semibold">{t("pending.moreDocs")}</p>
            <DocumentUploader done={documents.map((d) => d.type)} />
          </div>
        </Card>
      )}
    </div>
  );
}
