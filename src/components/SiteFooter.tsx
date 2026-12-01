import { useTranslations } from "next-intl";

export function SiteFooter() {
  const t = useTranslations("common");
  return (
    <footer className="border-t border-line/70 py-8 text-center text-sm text-muted">
      {t("footer", { year: new Date().getFullYear() })}
    </footer>
  );
}
