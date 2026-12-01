import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LogoMark } from "./brand/LogoMark";
import { LanguageToggle } from "./LanguageToggle";

export function SiteHeader() {
  const t = useTranslations("common");
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-xl">
          <LogoMark className="size-9 shrink-0" />
          <span className="text-[15px] leading-tight font-bold tracking-tight">{t("brand")}</span>
        </Link>
        <LanguageToggle />
      </div>
    </header>
  );
}
