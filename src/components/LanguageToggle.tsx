"use client";

import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Switches between Hindi and English on the same page, keeping the query string. */
export function LanguageToggle({ className }: { className?: string }) {
  const t = useTranslations("common");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const next = locale === "hi" ? "en" : "hi";

  return (
    <button
      type="button"
      aria-label={t("languageLabel")}
      lang={next}
      disabled={isPending}
      onClick={() => {
        const query = window.location.search;
        startTransition(() => {
          router.replace(`${pathname}${query}`, { locale: next });
        });
      }}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold",
        "text-ink ring-1 ring-line transition-colors hover:bg-brand-50 disabled:opacity-60",
        className,
      )}
    >
      <Languages className="size-4 text-brand-600" aria-hidden="true" />
      {t("switchToOther")}
    </button>
  );
}
