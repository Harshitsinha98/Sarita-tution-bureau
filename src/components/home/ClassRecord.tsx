import { Check, CheckCheck, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Hero signature visual: the record of one class, written like an Indian school register.
 * A ruled sheet with an orange margin line; each entry lands with its time, and the
 * "verified" ink stamp comes down once the parent confirms. Behind it sits the month's
 * attendance register. Sample content (labelled), CSS-only animation, plays once.
 */

const at = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });
const FIRST_ENTRY_MS = 700;
const ENTRY_STEP_MS = 360;

/** December: 24 planned classes, 21 by the teacher, 1 by a backup teacher, 2 not held. */
const REGISTER: ("held" | "backup" | "missed")[] = Array.from({ length: 24 }, (_, i) =>
  i === 13 ? "backup" : i === 9 || i === 20 ? "missed" : "held",
);

export function ClassRecord() {
  const t = useTranslations("home.record");
  const entries = [
    { time: "5:02", text: t("e1"), note: t("e1Note") },
    { time: "5:58", text: t("e2") },
    { time: "5:59", text: t("e3") },
    { time: "6:05", text: t("e4"), whatsapp: true },
    { time: "6:07", text: t("e5"), confirm: true },
  ];
  const stampMs = FIRST_ENTRY_MS + entries.length * ENTRY_STEP_MS + 120;

  return (
    <figure
      aria-label={t("label")}
      className="relative mx-auto w-full max-w-[29.5rem] pr-7 pb-[7.25rem] sm:pr-10 lg:mr-0 lg:ml-auto"
    >
      {/* Month register, behind */}
      <div
        className="absolute top-14 right-0 bottom-0 left-5 animate-rise rotate-[2.5deg] rounded-[1.375rem] bg-[#f1edff] shadow-[0_30px_60px_-42px_rgb(16_20_38/0.5)] ring-1 ring-navy/[0.06]"
        style={at(0)}
      >
        <div className="absolute bottom-5 left-6 right-32">
          <p className="text-[11px] font-semibold text-navy/55 uppercase [&:lang(en)]:tracking-[0.12em]">
            {t("registerTitle")}
          </p>
          <div className="mt-2 flex items-end gap-3">
            <ol aria-hidden="true" className="grid grid-cols-12 gap-[3px]">
              {REGISTER.map((day, i) => (
                <li
                  key={i}
                  className={cn(
                    "flex size-[13px] items-center justify-center rounded-[3px] text-[8px] leading-none font-bold",
                    day === "held" && "bg-navy/80",
                    day === "backup" && "bg-white text-saffron-ink ring-1 ring-saffron",
                    day === "missed" && "ring-1 ring-navy/20 ring-inset",
                  )}
                >
                  {day === "backup" ? "B" : null}
                </li>
              ))}
            </ol>
            <p className="pb-px text-sm font-semibold whitespace-nowrap text-navy tabular-nums">
              {t("registerSummary")}
            </p>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-navy/55">{t("registerLegend")}</p>
        </div>
      </div>

      {/* Class record, in front */}
      <div
        className="relative animate-rise overflow-hidden rounded-[1.375rem] bg-[#fffdf9] shadow-[0_1px_0_#fff_inset,0_44px_80px_-50px_rgb(16_20_38/0.6),0_12px_24px_-18px_rgb(16_20_38/0.2)] ring-1 ring-navy/[0.08]"
        style={at(120)}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-5">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[11px] font-semibold text-saffron-ink uppercase [&:lang(en)]:tracking-[0.16em]">
              {t("title")}
              <span className="font-medium tracking-normal text-navy/35 normal-case tabular-nums">
                {t("number")}
              </span>
            </p>
            <p className="mt-2 font-display text-[1.6rem] leading-tight text-navy">{t("subject")}</p>
            <p className="mt-0.5 text-sm text-navy/55">{t("when")}</p>
          </div>
          <span className="shrink-0 rounded-md bg-lavender px-2 py-0.5 text-[11px] font-semibold text-navy/70">
            {t("sample")}
          </span>
        </div>

        <div className="mx-6 mt-4 flex items-center gap-3 rounded-xl bg-paper px-3 py-2.5 ring-1 ring-navy/[0.06] ring-inset">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy text-[12px] font-semibold tracking-wide text-white"
          >
            PS
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-navy">{t("teacher")}</p>
            <p className="text-xs leading-snug text-navy/55">{t("teacherRole")}</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
            <Check className="size-3" aria-hidden="true" />
            {t("verified")}
          </span>
        </div>

        <ol className="relative mt-4 border-t border-navy/[0.07]">
          {/* Notebook margin: a double orange rule between time and entry */}
          <span aria-hidden="true" className="absolute top-0 bottom-0 left-[4.25rem] w-px bg-saffron/55" />
          <span
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-[calc(4.25rem+3px)] w-px bg-saffron/20"
          />
          {entries.map((entry, index) => (
            <li
              key={entry.time}
              className="relative grid animate-rise grid-cols-[4.25rem_1fr] items-center border-b border-dashed border-navy/[0.09] last:border-b-0"
              style={at(FIRST_ENTRY_MS + index * ENTRY_STEP_MS)}
            >
              <span className="pr-3.5 text-right text-xs font-medium text-navy/45 tabular-nums">
                {entry.time}
              </span>
              <span className="relative flex min-h-12 items-center gap-2 py-2.5 pr-5 pl-5 text-[14px] text-navy">
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1/2 -left-[5px] size-[9px] -translate-y-1/2 rounded-full ring-[3px] ring-[#fffdf9]",
                    entry.confirm ? "bg-navy" : "bg-saffron",
                  )}
                />
                <span className="min-w-0">{entry.text}</span>
                {entry.note && <span className="text-xs font-semibold text-emerald-700">{entry.note}</span>}
                {entry.whatsapp && <CheckCheck className="size-4 shrink-0 text-sky-500" aria-hidden="true" />}
                {entry.confirm && (
                  <span className="ml-auto shrink-0 rounded-full bg-navy px-2.5 py-0.5 text-[11px] font-bold text-white">
                    {t("yes")}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>

        <div className="flex items-center gap-2.5 border-t border-navy/[0.07] bg-paper/80 py-3.5 pr-28 pl-6">
          <ShieldCheck className="size-4 shrink-0 text-navy/45" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-navy/60">{t("footer")}</p>
        </div>
      </div>

      <Stamp
        center={t("stampCenter")}
        ring={t("stampRing")}
        className="absolute right-0 bottom-[4.5rem] sm:right-1"
        style={at(stampMs)}
      />
    </figure>
  );
}

/** Round rubber stamp in saffron ink: double ring, text around, check in the middle. */
function Stamp({
  center,
  ring,
  className,
  style,
}: {
  center: string;
  ring: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none size-[6.75rem] -rotate-[14deg] text-saffron", className)}
    >
      <div className="size-full animate-stamp mix-blend-multiply" style={style}>
        <svg viewBox="0 0 120 120" className="size-full">
          <defs>
            <path id="stamp-ring-path" d="M60,60 m-42,0 a42,42 0 1,1 84,0 a42,42 0 1,1 -84,0" />
            <filter id="stamp-ink" x="-10%" y="-10%" width="120%" height="120%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
              <feDisplacementMap in="SourceGraphic" scale="2.4" />
            </filter>
          </defs>
          <g filter="url(#stamp-ink)">
            <g fill="none" stroke="currentColor">
              <circle cx="60" cy="60" r="56" strokeWidth="3.2" />
              <circle cx="60" cy="60" r="50.5" strokeWidth="1.1" />
              <circle cx="60" cy="60" r="32" strokeWidth="1.3" />
              <path
                d="M50 52.5 l6.5 6.5 l13.5 -14"
                strokeWidth="3.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
            <g fill="currentColor">
              <text fontSize="9" fontWeight="700" letterSpacing="1">
                <textPath href="#stamp-ring-path" textLength="258" lengthAdjust="spacing">
                  {ring}
                </textPath>
              </text>
              <text x="60" y="78" textAnchor="middle" fontSize="11" fontWeight="800" letterSpacing="0.6">
                {center}
              </text>
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
