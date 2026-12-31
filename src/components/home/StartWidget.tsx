"use client";

import { ArrowRight } from "lucide-react";
import { m } from "motion/react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Link } from "@/i18n/navigation";
import type { RequestMode, TeachingMode } from "@/lib/domain";
import { requestModesForClass } from "@/lib/modes";
import { cn } from "@/lib/utils";
import { inkButton } from "./styles";

export type StartClass = { code: string; modes: TeachingMode[] };

/**
 * "Start in 1 minute": the visitor picks a class (and how to study), then lands on /request
 * with both already filled in. Nothing is sent from here; it is only a shortcut.
 */
export function StartWidget({ classes, compact = false }: { classes: StartClass[]; compact?: boolean }) {
  const t = useTranslations("home.start");
  const tHome = useTranslations("home");
  const groupId = useId();
  const modeId = useId();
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

  return (
    <div className={cn("glass-strong rounded-[1.75rem] p-4 sm:p-5", compact && "text-left")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-bold">{t("title")}</p>
        <p className="text-xs font-medium text-muted">{t("note")}</p>
      </div>

      <p id={groupId} className="mt-4 text-sm font-semibold text-ink/80">
        {t("classLabel")}
      </p>
      <div role="radiogroup" aria-labelledby={groupId} className="mt-2 grid grid-cols-6 gap-1.5">
        {classes.map((c) => {
          const active = c.code === classCode;
          return (
            <m.button
              key={c.code}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={t("classShort", { n: c.code })}
              whileTap={{ scale: 0.92 }}
              onClick={() => setClassCode(active ? null : c.code)}
              className={cn(
                "min-h-11 cursor-pointer rounded-xl text-[15px] font-semibold tabular-nums transition-colors duration-200",
                active
                  ? "bg-ink text-white shadow-md shadow-ink/20"
                  : "bg-white/70 text-ink ring-1 ring-ink/10 hover:bg-white",
              )}
            >
              {c.code}
            </m.button>
          );
        })}
      </div>

      <div className="mt-4 min-h-[4.25rem]">
        {selected && modes.length > 1 ? (
          <>
            <p id={modeId} className="text-sm font-semibold text-ink/80">
              {t("modeLabel")}
            </p>
            <div
              role="radiogroup"
              aria-labelledby={modeId}
              className="mt-2 grid grid-cols-3 gap-1 rounded-2xl bg-ink/[0.05] p-1"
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
                      "min-h-10 cursor-pointer rounded-xl text-sm font-semibold transition-all duration-200",
                      active ? "bg-white text-ink shadow-sm" : "text-ink/60 hover:text-ink",
                    )}
                  >
                    {modeLabel[option]}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <p className="pt-2 text-sm text-muted" aria-live="polite">
            {selected ? (modes[0] === "home" ? t("homeOnly") : t("onlineOnly")) : t("pickClass")}
          </p>
        )}
      </div>

      <Link href={{ pathname: "/request", query }} className={inkButton("mt-2 w-full text-base")}>
        {tHome("ctaPrimary")}
        <ArrowRight
          className="size-4.5 transition-transform duration-200 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>
    </div>
  );
}
