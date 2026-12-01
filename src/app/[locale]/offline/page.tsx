import { WifiOff } from "lucide-react";
import { toLocale } from "@/i18n/routing";
import { getTranslations, setRequestLocale } from "next-intl/server";

type Props = { params: Promise<{ locale: string }> };

// Pre-cached by the service worker and shown when a page cannot load offline.
export default async function OfflinePage({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("offline");
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-6 text-center">
      <div>
        <WifiOff className="mx-auto size-10 text-brand-600" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold">{t("title")}</h1>
        <p className="mt-2 text-muted">{t("body")}</p>
      </div>
    </main>
  );
}
