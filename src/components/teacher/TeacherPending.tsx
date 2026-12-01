import { CheckCircle2, Clock } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Badge, Card, SectionTitle } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import type { TeacherStatus } from "@/lib/domain";
import { DocumentUploader } from "./DocumentUploader";

type Doc = { id: string; type: "photo" | "government_id" | "qualification_proof" | "police_verification" | "other"; verified_at: string | null };

/** What a teacher sees until an admin approves them. */
export async function TeacherPending({ status, documents }: { status: TeacherStatus | null; documents: Doc[] }) {
  const t = await getTranslations();
  if (!status) {
    return (
      <Card className="space-y-4 text-center">
        <p>{t("pending.noApplication")}</p>
        <Link href="/teach/apply" className={buttonClasses({ full: true })}>
          {t("pending.applyNow")}
        </Link>
      </Card>
    );
  }
  const message = status === "approved" ? null : t(`pending.${status}`);
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">{t("pending.title")}</h1>
          <Badge tone={status === "rejected" || status === "blocked" ? "danger" : "warning"}>{t(`status.teacher.${status}`)}</Badge>
        </div>
        {message && (
          <div className="mt-3">
            <Alert tone={status === "rejected" || status === "blocked" ? "danger" : "brand"}>{message}</Alert>
          </div>
        )}
        {status === "rejected" && (
          <Link href="/teach/apply" className={buttonClasses({ variant: "secondary", size: "md", className: "mt-3" })}>
            {t("pending.applyNow")}
          </Link>
        )}
      </Card>
      {status !== "blocked" && status !== "rejected" && (
        <Card>
          <SectionTitle>{t("pending.docsTitle")}</SectionTitle>
          {documents.length > 0 && (
            <ul className="mb-4 space-y-2">
              {documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    {d.verified_at ? <CheckCircle2 className="size-4 text-success" aria-hidden="true" /> : <Clock className="size-4 text-muted" aria-hidden="true" />}
                    {t(`pending.docType.${d.type}`)}
                  </span>
                  <Badge tone={d.verified_at ? "success" : "neutral"}>{d.verified_at ? t("pending.verified") : t("pending.uploaded")}</Badge>
                </li>
              ))}
            </ul>
          )}
          <DocumentUploader done={documents.map((d) => d.type)} />
        </Card>
      )}
    </div>
  );
}
