import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { ReportCard } from "@/components/report/ReportCard";
import { buttonClasses } from "@/components/ui/button-styles";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { loadReport } from "@/lib/reports";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string; id: string }> };

export default async function ParentReport({ params }: Props) {
  const { locale: raw, id } = await params;
  const locale = toLocale(raw);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTranslations();
  const report = await loadReport(await createSupabaseServerClient(), id);
  if (!report) notFound();
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <Link href="/parent/reports" className="text-sm font-semibold text-brand-700 print:hidden">
        {t("report.back")}
      </Link>
      <ReportCard report={report} locale={locale} />
      <div className="grid gap-2 print:hidden">
        <a href={`/api/reports/${report.id}/image?download=1`} className={buttonClasses({ full: true, size: "md" })}>
          <Download className="size-4" aria-hidden="true" />
          {t("report.downloadImage")}
        </a>
        <PrintButton label={t("common.print")} />
      </div>
    </div>
  );
}
