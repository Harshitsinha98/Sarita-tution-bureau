"use client";

import { ArrowRight, House, Video } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Link } from "@/i18n/navigation";
import type { RequestMode, TeachingMode } from "@/lib/domain";
import { requestModesForClass } from "@/lib/modes";
import { cn } from "@/lib/utils";

export type StartClass = { code: string; modes: TeachingMode[] };

/**
 * "Find the right teacher": pick the class (and how to study, when the class allows both),
 * then go to /request with both filled in (validated there by requestPrefill). Nothing is sent
 * from here, and the button always works, even before a class is picked.
 */
export function StartWidget({ classes }: { classes: StartClass[] }) {
  const t = useTranslations("home.start");
  const tHome = useTranslations("home");
  const titleId = useId();
  const [classCode, setClassCode] = useState<string | null>(null);
  const [mode, setMode] = useState<RequestMode | null>(null);

  const selected = classes.find((c) => c.code === classCode);
  const modes = selected ? requestModesForClass(selected.modes) : [];
  const chosenMode = mode && modes.includes(mode) ? mode : modes.length > 1 ? null : (modes[0] ?? null);
  const modeLabel: Record<RequestMode, string> = {
    home: t("modeHome"),
    online: t("modeOnline"),
    either: t("modeEither"),
  };
  const query: Record<string, string> = {};
  if (classCode) query.class = classCode;
  if (chosenMode) query.mode = chosenMode;
  const step = !selected ? "hint" : modes.length > 1 ? "modes" : `only-${modes[0]}`;

  return (
    <div className="rounded-2xl bg-white p-5 shadow-[0_1px_0_#fff_inset,0_28px_56px_-34px_rgb(16_20_38/0.35),0_2px_6px_-3px_rgb(16_20_38/0.08)] ring-1 ring-navy/[0.08] sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id={titleId} className="text-[17px] leading-snug font-semibold text-navy">
            {t("title")}
          </h2>
          <p className="mt-1 text-sm text-navy/60">{t("subtitle")}</p>
        </div>
        <span className="hidden shrink-0 rounded-md bg-lavender px-2 py-1 text-xs font-semibold text-[#4934cc] sm:inline-block">
          {t("freeBadge")}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-labelledby={titleId}
        className="mt-5 grid grid-cols-6 gap-1.5 sm:grid-flow-col sm:grid-cols-none sm:auto-cols-fr"
      >
        {classes.map((c) => {
          const active = c.code === classCode;
          return (
            <m.button
              key={c.code}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={t("classShort", { n: c.code })}
              whileTap={{ scale: 0.93 }}
              onClick={() => setClassCode(active ? null : c.code)}
              className={cn(
                "relative flex h-12 cursor-pointer items-center justify-center rounded-[10px] text-[15px] font-semibold tabular-nums",
                "transition-[background-color,color,box-shadow,translate] duration-200 ease-out",
                active
                  ? "bg-navy text-white shadow-[0_10px_20px_-10px_rgb(16_20_38/0.7)]"
                  : "bg-paper text-navy ring-1 ring-navy/[0.09] ring-inset hover:-translate-y-px hover:bg-white hover:ring-navy/25",
              )}
            >
              {c.code}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-saffron"
                />
              )}
            </m.button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-dashed border-navy/[0.12] pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex min-h-10 min-w-0 items-center" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={step}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              {step === "hint" && <p className="text-sm text-navy/50">{t("pickClass")}</p>}
              {step === "modes" && (
                <div
                  role="radiogroup"
                  aria-label={t("modeLabel")}
                  className="inline-flex rounded-xl bg-paper p-1 ring-1 ring-navy/[0.08] ring-inset"
                >
                  {modes.map((option) => {
                    const active = option === chosenMode;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setMode(option)}
                        className={cn(
                          "min-h-9 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-[background-color,color,box-shadow] duration-200",
                          active
                            ? "bg-white text-navy shadow-[0_1px_3px_rgb(16_20_38/0.12)]"
                            : "text-navy/55 hover:text-navy",
                        )}
                      >
                        {modeLabel[option]}
                      </button>
                    );
                  })}
                </div>
              )}
              {step.startsWith("only-") && (
                <p className="flex items-center gap-2 text-sm font-medium text-navy/70">
                  {modes[0] === "home" ? (
                    <House className="size-4 text-saffron-ink" aria-hidden="true" />
                  ) : (
                    <Video className="size-4 text-saffron-ink" aria-hidden="true" />
                  )}
                  {modes[0] === "home" ? t("homeOnly") : t("onlineOnly")}
                </p>
              )}
            </m.div>
          </AnimatePresence>
        </div>

        <Link
          href={{ pathname: "/request", query }}
          className="group inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-navy px-5 text-[15px] font-semibold text-white shadow-[0_12px_24px_-12px_rgb(16_20_38/0.7),inset_0_1px_0_rgb(255_255_255/0.12)] transition-[background-color,translate] duration-200 hover:-translate-y-px hover:bg-[#1b2140] active:translate-y-0"
        >
          {classCode ? t("ctaWithClass", { n: classCode }) : tHome("ctaPrimary")}
          <ArrowRight
            className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>
    </div>
  );
}
