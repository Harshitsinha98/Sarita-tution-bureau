import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/ui/button-styles";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations();
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-6 text-center">
      <div>
        <h1 className="text-2xl font-bold">{t("notFound.title")}</h1>
        <p className="mt-2 text-muted">{t("notFound.body")}</p>
        <Link href="/" className={buttonClasses({ size: "md", className: "mt-6" })}>
          {t("common.backHome")}
        </Link>
      </div>
    </main>
  );
}
