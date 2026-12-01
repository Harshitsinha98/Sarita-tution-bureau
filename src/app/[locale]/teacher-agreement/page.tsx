import { setRequestLocale } from "next-intl/server";
import { LegalPage } from "@/components/LegalPage";
import { toLocale } from "@/i18n/routing";
import { DEFAULT_RESCHEDULE_NOTICE_HOURS } from "@/lib/config";
import { getPublicCatalog } from "@/lib/settings";

type Props = { params: Promise<{ locale: string }> };

export default async function Page({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const catalog = await getPublicCatalog();
  return (
    <LegalPage
      doc="teacherAgreement"
      version={catalog.teacherAgreementVersion}
      values={{ days: catalog.guaranteeDays, hours: DEFAULT_RESCHEDULE_NOTICE_HOURS }}
    />
  );
}
