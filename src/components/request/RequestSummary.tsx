"use client";

import { CalendarCheck, Check, PhoneCall, Sparkles } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export type SummaryRow = { key: string; label: string; value: string | null };

/**
 * Live "request card" beside the wizard: each answer is written in as it is given, and a
 * meter shows how ready the request is. Purely a mirror of the form state.
 */
export function RequestSummary({ rows, className }: { rows: SummaryRow[]; className?: string }) {
  const t = useTranslations("request.wizard");
  const filled = rows.filter((r) => r.value).length;
  const pct = rows.length ? Math.round((filled / rows.length) * 100) : 0;

  return (
    <aside
      className={cn("overflow-hidden rounded-[1.375rem] bg-[#fffdf9] ring-1 ring-navy/[0.08]", className)}
      aria-label={t("summaryTitle")}
    >
      <div className="px-5 pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[11px] font-semibold text-saffron-ink uppercase [&:lang(en)]:tracking-[0.16em]">
            {t("summaryTitle")}
          </p>
          <p className="text-xs font-semibold text-navy/55 tabular-nums" aria-live="polite">
            {t("summaryReady", { pct })}
          </p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-navy/[0.07]">
          <m.div
            className="h-full rounded-full bg-linear-to-r from-saffron to-saffron-ink"
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 22 }}
          />
        </div>
      </div>

      <dl className="relative mt-4 border-t border-navy/[0.07]">
        <span aria-hidden="true" className="absolute top-0 bottom-0 left-[6.5rem] w-px bg-saffron/40" />
        {rows.map((row) => (
          <div
            key={row.key}
            className="grid grid-cols-[6.5rem_1fr] items-center border-b border-dashed border-navy/[0.08] last:border-b-0"
          >
            <dt className="py-2.5 pr-3 pl-5 text-xs text-navy/50">{row.label}</dt>
            <dd className="relative min-h-10 py-2.5 pr-5 pl-4 text-[14px] text-navy">
              <AnimatePresence mode="wait" initial={false}>
                {row.value ? (
                  <m.span
                    key={row.value}
                    className="flex items-center gap-2"
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                  >
                    <span className="min-w-0 font-medium">{row.value}</span>
                    <Check className="ml-auto size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  </m.span>
                ) : (
                  <m.span
                    key="empty"
                    className="block h-px w-12 bg-navy/15"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <span className="sr-only">{t("empty")}</span>
                  </m.span>
                )}
              </AnimatePresence>
            </dd>
          </div>
        ))}
      </dl>

      <div className="border-t border-navy/[0.07] bg-paper/80 px-5 py-4">
        <p className="text-xs font-semibold text-navy/70">{t("nextTitle")}</p>
        <ol className="mt-2.5 space-y-2">
          {[
            { icon: PhoneCall, text: t("next1") },
            { icon: Sparkles, text: t("next2") },
            { icon: CalendarCheck, text: t("next3") },
          ].map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-2.5 text-[13px] text-navy/70">
              <Icon className="size-4 shrink-0 text-saffron-ink" aria-hidden="true" />
              {text}
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
