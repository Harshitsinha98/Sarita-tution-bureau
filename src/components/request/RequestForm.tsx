"use client";

import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Atom,
  BookOpen,
  Calculator,
  CheckCircle2,
  FlaskConical,
  Globe,
  House,
  Layers,
  Leaf,
  MapPin,
  MessageCircle,
  Monitor,
  Moon,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Video,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { PhoneLoginForm } from "@/components/auth/PhoneLoginForm";
import { HomeMotion } from "@/components/home/HomeMotion";
import { readUtm } from "@/components/UtmCapture";
import { Alert } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import type { RequestMode, TeachingMode } from "@/lib/domain";
import { needsLocality, requestModesForClass } from "@/lib/modes";
import { cn } from "@/lib/utils";
import { OptionCard } from "./OptionCard";
import { RequestSummary, type SummaryRow } from "./RequestSummary";

export type { Choice } from "@/components/ui/Chips";
import type { Choice } from "@/components/ui/Chips";

export type ClassChoice = Choice & { modes: TeachingMode[] };

type Props = {
  classes: ClassChoice[];
  boards: Choice[];
  subjects: Choice[];
  budgets: Choice[];
  localities: Choice[];
  slots: Choice[];
  consentVersion: string;
  isLoggedInParent: boolean;
  defaultParentName: string;
  whatsappHref: string;
  termsHref: string;
  privacyHref: string;
  /** From the homepage "start" widget (?class=&mode=), already validated by the page. */
  initialClass?: string;
  initialMode?: RequestMode;
};

type StepId = "child" | "mode" | "board" | "subjects" | "area" | "time" | "budget" | "parent";

const SUBJECT_ICONS: Record<string, ReactNode> = {
  all: <Layers className="size-5" />,
  maths: <Calculator className="size-5" />,
  science: <FlaskConical className="size-5" />,
  english: <span className="font-display">Aa</span>,
  hindi: <span className="font-display">अ</span>,
  sst: <Globe className="size-5" />,
  sanskrit: <span className="font-display">सं</span>,
  computer: <Monitor className="size-5" />,
  physics: <Atom className="size-5" />,
  chemistry: <FlaskConical className="size-5" />,
  biology: <Leaf className="size-5" />,
};

const SLOT_ICONS: Record<string, ReactNode> = {
  morning: <Sunrise className="size-5" />,
  afternoon: <Sun className="size-5" />,
  evening: <Sunset className="size-5" />,
  night: <Moon className="size-5" />,
};

/** Single-choice steps move on by themselves, after a short beat so the tap is seen. */
const AUTO_NEXT_MS = 320;

/**
 * Free-demo request as a short conversation: one question per screen, big answers, the
 * child's name used in the questions, and a live request card that fills in beside it.
 * Same data, validation, OTP step and API call as before.
 */
export function RequestForm(props: Props) {
  const t = useTranslations("request");
  const w = useTranslations("request.wizard");
  const groupId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstRender = useRef(true);

  const [phase, setPhase] = useState<"details" | "phone" | "done">("details");
  const [current, setCurrent] = useState<StepId>("child");
  const [direction, setDirection] = useState(1);
  const [stepError, setStepError] = useState(false);
  const [parentName, setParentName] = useState(props.defaultParentName);
  const [childName, setChildName] = useState("");
  const [classCode, setClassCode] = useState(props.initialClass ?? "");
  const [mode, setMode] = useState<RequestMode | "">(props.initialMode ?? "");
  const [board, setBoard] = useState("");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [localityId, setLocalityId] = useState("");
  const [localityText, setLocalityText] = useState("");
  const [areaQuery, setAreaQuery] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [consent, setConsent] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const classModes = props.classes.find((c) => c.code === classCode)?.modes ?? [];
  const modeChoices = requestModesForClass(classModes);
  // A class taught one way only (e.g. class 1-5 home, 11-12 online) needs no choice.
  const effectiveMode: RequestMode | "" =
    modeChoices.length === 1 ? modeChoices[0]! : modeChoices.includes(mode as RequestMode) ? mode : "";
  const showLocality = effectiveMode === "" || needsLocality(effectiveMode);

  const steps: StepId[] = [
    "child",
    ...(modeChoices.length > 1 ? (["mode"] as const) : []),
    "board",
    "subjects",
    ...(showLocality ? (["area"] as const) : []),
    "time",
    "budget",
    "parent",
  ];
  const index = Math.max(0, steps.indexOf(current));
  const name = childName.trim() || w("yourChild");

  const valid: Record<StepId, boolean> = {
    child: Boolean(childName.trim() && classCode),
    mode: Boolean(effectiveMode),
    board: Boolean(board),
    subjects: subjects.length > 0,
    area: Boolean(localityId),
    time: slots.length > 0,
    budget: Boolean(budget),
    parent: Boolean(parentName.trim() && consent),
  };

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [current, phase]);

  useEffect(
    () => () => {
      if (autoTimer.current) clearTimeout(autoTimer.current);
    },
    [],
  );

  const toggle = (list: string[], set: (v: string[]) => void, code: string) =>
    set(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);

  function go(to: StepId, dir: number) {
    setDirection(dir);
    setStepError(false);
    setCurrent(to);
  }

  function back() {
    if (index > 0) go(steps[index - 1]!, -1);
  }

  async function next() {
    if (autoTimer.current) clearTimeout(autoTimer.current);
    if (!valid[current]) {
      setStepError(true);
      return;
    }
    if (current !== "parent") {
      go(steps[index + 1]!, 1);
      return;
    }
    // Final step: every earlier step must still be valid (answers can change on the way back).
    const firstInvalid = steps.find((s) => !valid[s]);
    if (firstInvalid) {
      go(firstInvalid, -1);
      setStepError(true);
      return;
    }
    if (props.isLoggedInParent) await submit();
    else setPhase("phone");
  }

  /** Pick a single answer, then move on by itself (only if the step is now complete). */
  function pickAndContinue(apply: () => void, stepAfterPick: StepId) {
    apply();
    setStepError(false);
    if (autoTimer.current) clearTimeout(autoTimer.current);
    const following = steps[steps.indexOf(stepAfterPick) + 1];
    if (!following) return;
    autoTimer.current = setTimeout(() => {
      setDirection(1);
      // Only move if the visitor is still on that question (they may have pressed Back).
      setCurrent((now) => (now === stepAfterPick ? following : now));
    }, AUTO_NEXT_MS);
  }

  async function submit(): Promise<void> {
    setBusy(true);
    setSubmitError(null);
    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          parentName,
          childName,
          classCode,
          board,
          subjects,
          mode: effectiveMode || "home",
          localityId: showLocality ? localityId || null : null,
          localityText: showLocality ? localityText : "",
          slots,
          budgetBand: budget,
          consent,
          consentVersion: props.consentVersion,
          whatsappOptIn,
          utm: readUtm(),
        }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (response.ok && data?.ok) {
        setPhase("done");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (data?.error === "not_logged_in") {
        setPhase("phone");
        return;
      }
      const known = [
        "not_parent",
        "too_many_requests",
        "consent_outdated",
        "invalid_mode",
        "invalid",
      ] as const;
      const code = known.find((k) => k === data?.error) ?? "generic";
      setSubmitError(t(`errors.${code}`));
      setPhase("details");
    } catch {
      setSubmitError(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  const label = (list: Choice[], code: string) => list.find((c) => c.code === code)?.label ?? null;
  const modeLabel = (m: RequestMode) => t(`modeOption.${m}`);
  const summaryRows: SummaryRow[] = [
    { key: "child", label: w("rowChild"), value: childName.trim() || null },
    { key: "class", label: t("class"), value: classCode ? label(props.classes, classCode) : null },
    { key: "mode", label: w("rowMode"), value: effectiveMode ? modeLabel(effectiveMode) : null },
    { key: "board", label: t("board"), value: board ? label(props.boards, board) : null },
    {
      key: "subjects",
      label: t("subjects"),
      value: subjects.length
        ? subjects
            .map((s) => label(props.subjects, s))
            .filter(Boolean)
            .join(", ")
        : null,
    },
    ...(showLocality
      ? [
          {
            key: "area",
            label: t("locality"),
            value: localityId ? label(props.localities, localityId) : null,
          },
        ]
      : []),
    {
      key: "time",
      label: t("slots"),
      value: slots.length
        ? props.slots
            .filter((s) => slots.includes(s.code))
            .map((s) => s.label.split(" (")[0])
            .join(", ")
        : null,
    },
    { key: "budget", label: t("budget"), value: budget ? label(props.budgets, budget) : null },
  ];

  if (phase === "done") {
    return (
      <HomeMotion>
        <div className="mx-auto max-w-lg rounded-[1.75rem] bg-white p-7 text-center shadow-[0_30px_60px_-40px_rgb(16_20_38/0.5)] ring-1 ring-navy/[0.08] sm:p-10">
          <m.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 16 }}
          >
            <CheckCircle2 className="mx-auto size-16 text-emerald-600" aria-hidden="true" />
          </m.div>
          <h1 ref={headingRef} tabIndex={-1} className="mt-5 font-display text-3xl text-navy outline-none">
            {t("doneTitle")}
          </h1>
          <p className="mt-3 text-navy/65">{t("doneBody")}</p>
          <div className="mt-7 flex flex-col gap-3">
            <Link
              href="/parent"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-navy font-semibold text-white"
            >
              {t("doneDashboard")}
            </Link>
            <a
              href={props.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl font-semibold text-navy ring-1 ring-navy/15"
            >
              <MessageCircle className="size-5 text-emerald-600" aria-hidden="true" />
              {t("doneWhatsapp")}
            </a>
          </div>
        </div>
      </HomeMotion>
    );
  }

  return (
    <HomeMotion>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-10">
        <div className="min-w-0">
          {/* Title and promises */}
          <div className="mb-6">
            <h1 className="font-display text-[2rem] leading-tight text-navy sm:text-[2.5rem]">
              {t("title")}
            </h1>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm font-medium text-navy/65">
              {[w("trust1"), w("trust2"), w("trust3")].map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-saffron" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[1.75rem] bg-white shadow-[0_30px_60px_-44px_rgb(16_20_38/0.55),0_2px_6px_-3px_rgb(16_20_38/0.08)] ring-1 ring-navy/[0.08]">
            {phase === "phone" ? (
              <div className="space-y-4 p-6 sm:p-8">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy/60 hover:text-navy"
                  onClick={() => setPhase("details")}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  {w("back")}
                </button>
                <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl text-navy outline-none">
                  {t("stepPhone")}
                </h2>
                <p className="text-navy/60">{t("phoneIntro")}</p>
                {submitError && <Alert tone="danger">{submitError}</Alert>}
                <PhoneLoginForm embedded onVerified={submit} />
                {busy && <p className="text-center text-navy/55">{t("submitting")}</p>}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void next();
                }}
                noValidate
              >
                {/* Progress */}
                <div className="px-6 pt-5 sm:px-8 sm:pt-6">
                  <div className="flex items-center justify-between text-xs font-semibold text-navy/50">
                    <span className="tabular-nums">{w("stepOf", { n: index + 1, total: steps.length })}</span>
                    {index > 0 && (
                      <button
                        type="button"
                        onClick={back}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-1.5 text-navy/60 hover:text-navy"
                      >
                        <ArrowLeft className="size-3.5" aria-hidden="true" />
                        {w("back")}
                      </button>
                    )}
                  </div>
                  <div className="mt-2.5 flex gap-1" aria-hidden="true">
                    {steps.map((s, i) => (
                      <span key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-navy/[0.08]">
                        <m.span
                          className="block h-full rounded-full bg-navy"
                          initial={false}
                          animate={{ width: i < index ? "100%" : i === index ? "45%" : "0%" }}
                          transition={{ duration: 0.35, ease: "easeOut" }}
                        />
                      </span>
                    ))}
                  </div>
                </div>

                <div className="relative overflow-hidden px-6 pt-6 pb-2 sm:px-8">
                  <AnimatePresence mode="wait" initial={false} custom={direction}>
                    <m.div
                      key={current}
                      custom={direction}
                      variants={{
                        enter: (d: number) => ({ opacity: 0, x: d * 28 }),
                        center: { opacity: 1, x: 0 },
                        exit: (d: number) => ({ opacity: 0, x: d * -20 }),
                      }}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.26, ease: [0.2, 0.7, 0.2, 1] }}
                    >
                      {current === "child" && (
                        <>
                          <h2
                            ref={headingRef}
                            tabIndex={-1}
                            className="font-display text-[1.7rem] leading-tight text-navy outline-none"
                          >
                            {w("qChild")}
                          </h2>
                          <label
                            htmlFor="childName"
                            className="mt-5 block text-sm font-semibold text-navy/80"
                          >
                            {t("childName")}
                          </label>
                          <input
                            id="childName"
                            value={childName}
                            maxLength={60}
                            autoComplete="off"
                            placeholder={w("childPlaceholder")}
                            onChange={(e) => setChildName(e.target.value)}
                            className="mt-2 min-h-14 w-full rounded-2xl bg-paper px-4 text-lg font-semibold text-navy ring-1 ring-navy/10 outline-none placeholder:font-normal placeholder:text-navy/35 focus:bg-white focus:ring-2 focus:ring-navy"
                          />
                          <p className="mt-1.5 text-xs text-navy/50">{t("childNameHint")}</p>
                          <p id={groupId} className="mt-6 text-sm font-semibold text-navy/80">
                            {w("whichClass")}
                          </p>
                          <div
                            role="radiogroup"
                            aria-labelledby={groupId}
                            className="mt-2 grid grid-cols-6 gap-1.5"
                          >
                            {props.classes.map((c) => {
                              const active = c.code === classCode;
                              return (
                                <m.button
                                  key={c.code}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  aria-label={c.label}
                                  whileTap={{ scale: 0.92 }}
                                  onClick={() => setClassCode(c.code)}
                                  className={cn(
                                    "relative h-12 cursor-pointer rounded-xl text-[15px] font-semibold tabular-nums transition-[background-color,color,box-shadow] duration-200",
                                    active
                                      ? "bg-navy text-white shadow-[0_10px_20px_-10px_rgb(16_20_38/0.7)]"
                                      : "bg-paper text-navy ring-1 ring-navy/[0.09] ring-inset hover:bg-white hover:ring-navy/25",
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
                          {classCode && modeChoices.length === 1 && (
                            <p className="mt-3 flex items-center gap-2 text-sm text-navy/65">
                              {modeChoices[0] === "online" ? (
                                <Video className="size-4 text-saffron-ink" aria-hidden="true" />
                              ) : (
                                <House className="size-4 text-saffron-ink" aria-hidden="true" />
                              )}
                              {t(modeChoices[0] === "online" ? "onlyOnline" : "onlyHome")}
                            </p>
                          )}
                        </>
                      )}

                      {current === "mode" && (
                        <Question
                          title={w("qMode", { name })}
                          hint={t("modeHint")}
                          headingRef={headingRef}
                          groupId={groupId}
                        >
                          <div role="radiogroup" aria-labelledby={groupId} className="grid gap-2.5">
                            {modeChoices.map((option) => (
                              <OptionCard
                                key={option}
                                selected={effectiveMode === option}
                                onSelect={() => pickAndContinue(() => setMode(option), "mode")}
                                label={modeLabel(option)}
                                sub={w(
                                  option === "home"
                                    ? "modeHomeSub"
                                    : option === "online"
                                      ? "modeOnlineSub"
                                      : "modeEitherSub",
                                )}
                                icon={
                                  option === "home" ? (
                                    <House className="size-5" />
                                  ) : option === "online" ? (
                                    <Video className="size-5" />
                                  ) : (
                                    <ArrowLeftRight className="size-5" />
                                  )
                                }
                              />
                            ))}
                          </div>
                        </Question>
                      )}

                      {current === "board" && (
                        <Question
                          title={w("qBoard", { name })}
                          hint={w("autoNext")}
                          headingRef={headingRef}
                          groupId={groupId}
                        >
                          <div role="radiogroup" aria-labelledby={groupId} className="grid gap-2.5">
                            {props.boards.map((b) => (
                              <OptionCard
                                key={b.code}
                                selected={board === b.code}
                                onSelect={() => pickAndContinue(() => setBoard(b.code), "board")}
                                label={b.label}
                                icon={
                                  <span className="text-[11px] tracking-tight">{b.code.slice(0, 4)}</span>
                                }
                              />
                            ))}
                          </div>
                        </Question>
                      )}

                      {current === "subjects" && (
                        <Question
                          title={w("qSubjects")}
                          hint={t("subjectsHint")}
                          headingRef={headingRef}
                          groupId={groupId}
                        >
                          <div
                            role="group"
                            aria-labelledby={groupId}
                            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                          >
                            {props.subjects.map((s) => (
                              <OptionCard
                                key={s.code}
                                multiple
                                compact
                                selected={subjects.includes(s.code)}
                                onSelect={() => {
                                  toggle(subjects, setSubjects, s.code);
                                  setStepError(false);
                                }}
                                label={s.label}
                                icon={SUBJECT_ICONS[s.code] ?? <BookOpen className="size-5" />}
                              />
                            ))}
                          </div>
                        </Question>
                      )}

                      {current === "area" && (
                        <Question
                          title={w("qArea")}
                          hint={w("areaWhy")}
                          headingRef={headingRef}
                          groupId={groupId}
                        >
                          <div className="relative">
                            <Search
                              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-navy/40"
                              aria-hidden="true"
                            />
                            <input
                              type="search"
                              value={areaQuery}
                              onChange={(e) => setAreaQuery(e.target.value)}
                              placeholder={w("areaSearch")}
                              aria-label={w("areaSearch")}
                              className="min-h-12 w-full rounded-xl bg-paper pr-4 pl-10 text-[15px] text-navy ring-1 ring-navy/10 outline-none placeholder:text-navy/40 focus:bg-white focus:ring-2 focus:ring-navy"
                            />
                          </div>
                          {(() => {
                            const q = areaQuery.trim().toLowerCase();
                            const shown = q
                              ? props.localities.filter((l) => l.label.toLowerCase().includes(q))
                              : props.localities;
                            return shown.length ? (
                              <div
                                role="radiogroup"
                                aria-labelledby={groupId}
                                className="mt-3 flex max-h-64 flex-wrap gap-2 overflow-y-auto p-0.5"
                              >
                                {shown.map((l) => {
                                  const active = l.code === localityId;
                                  return (
                                    <m.button
                                      key={l.code}
                                      type="button"
                                      role="radio"
                                      aria-checked={active}
                                      whileTap={{ scale: 0.94 }}
                                      onClick={() => {
                                        setLocalityId(l.code);
                                        setStepError(false);
                                      }}
                                      className={cn(
                                        "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-[background-color,color,box-shadow] duration-200",
                                        active
                                          ? "bg-navy text-white"
                                          : "bg-white text-navy ring-1 ring-navy/[0.12] hover:ring-navy/30",
                                      )}
                                    >
                                      {active && (
                                        <MapPin className="size-3.5 text-saffron" aria-hidden="true" />
                                      )}
                                      {l.label}
                                    </m.button>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="mt-3 text-sm text-navy/55">{w("areaNone")}</p>
                            );
                          })()}
                          <label
                            htmlFor="localityText"
                            className="mt-5 block text-sm font-semibold text-navy/80"
                          >
                            {t("localityDetail")}
                          </label>
                          <input
                            id="localityText"
                            value={localityText}
                            maxLength={120}
                            placeholder={t("localityDetailPlaceholder")}
                            onChange={(e) => setLocalityText(e.target.value)}
                            className="mt-2 min-h-12 w-full rounded-xl bg-paper px-4 text-[15px] text-navy ring-1 ring-navy/10 outline-none placeholder:text-navy/35 focus:bg-white focus:ring-2 focus:ring-navy"
                          />
                        </Question>
                      )}

                      {current === "time" && (
                        <Question
                          title={w("qTime", { name })}
                          hint={t("slotsHint")}
                          headingRef={headingRef}
                          groupId={groupId}
                        >
                          <div
                            role="group"
                            aria-labelledby={groupId}
                            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                          >
                            {props.slots.map((s) => {
                              const [main, range] = s.label.split(" (");
                              return (
                                <OptionCard
                                  key={s.code}
                                  multiple
                                  selected={slots.includes(s.code)}
                                  onSelect={() => {
                                    toggle(slots, setSlots, s.code);
                                    setStepError(false);
                                  }}
                                  label={main ?? s.label}
                                  sub={range ? range.replace(")", "") : undefined}
                                  icon={SLOT_ICONS[s.code]}
                                />
                              );
                            })}
                          </div>
                        </Question>
                      )}

                      {current === "budget" && (
                        <Question
                          title={w("qBudget")}
                          hint={w("budgetHint")}
                          headingRef={headingRef}
                          groupId={groupId}
                        >
                          <div role="radiogroup" aria-labelledby={groupId} className="grid gap-2.5">
                            {props.budgets.map((b, i) => (
                              <OptionCard
                                key={b.code}
                                selected={budget === b.code}
                                onSelect={() => pickAndContinue(() => setBudget(b.code), "budget")}
                                label={b.label}
                                icon={
                                  <span className="flex items-end gap-[3px]">
                                    {[0, 1, 2, 3].map((bar) => (
                                      <span
                                        key={bar}
                                        className={cn(
                                          "w-[3px] rounded-full bg-current",
                                          bar <= i ? "opacity-100" : "opacity-25",
                                        )}
                                        style={{ height: `${6 + bar * 3}px` }}
                                      />
                                    ))}
                                  </span>
                                }
                              />
                            ))}
                          </div>
                        </Question>
                      )}

                      {current === "parent" && (
                        <>
                          <h2
                            ref={headingRef}
                            tabIndex={-1}
                            className="font-display text-[1.7rem] leading-tight text-navy outline-none"
                          >
                            {w("qParent")}
                          </h2>
                          <label
                            htmlFor="parentName"
                            className="mt-5 block text-sm font-semibold text-navy/80"
                          >
                            {t("parentName")}
                          </label>
                          <input
                            id="parentName"
                            value={parentName}
                            maxLength={80}
                            autoComplete="name"
                            onChange={(e) => setParentName(e.target.value)}
                            className="mt-2 min-h-14 w-full rounded-2xl bg-paper px-4 text-lg font-semibold text-navy ring-1 ring-navy/10 outline-none focus:bg-white focus:ring-2 focus:ring-navy"
                          />
                          <div className="mt-5 space-y-3 rounded-2xl bg-paper p-4 ring-1 ring-navy/[0.06]">
                            <label className="flex cursor-pointer gap-3">
                              <input
                                type="checkbox"
                                className="mt-0.5 size-5 shrink-0 accent-[#101426]"
                                checked={consent}
                                onChange={(e) => setConsent(e.target.checked)}
                              />
                              <span className="text-sm text-navy/80">
                                {t("consent")}{" "}
                                <span className="text-navy/55">
                                  {t.rich("consentLinks", {
                                    terms: (chunks) => (
                                      <a
                                        href={props.termsHref}
                                        target="_blank"
                                        className="font-semibold text-navy underline"
                                      >
                                        {chunks}
                                      </a>
                                    ),
                                    privacy: (chunks) => (
                                      <a
                                        href={props.privacyHref}
                                        target="_blank"
                                        className="font-semibold text-navy underline"
                                      >
                                        {chunks}
                                      </a>
                                    ),
                                  })}
                                </span>
                              </span>
                            </label>
                            <label className="flex cursor-pointer gap-3">
                              <input
                                type="checkbox"
                                className="mt-0.5 size-5 shrink-0 accent-[#101426]"
                                checked={whatsappOptIn}
                                onChange={(e) => setWhatsappOptIn(e.target.checked)}
                              />
                              <span className="text-sm text-navy/80">{t("whatsappOptIn")}</span>
                            </label>
                          </div>
                          <RequestSummary rows={summaryRows} className="mt-5 lg:hidden" />
                        </>
                      )}
                    </m.div>
                  </AnimatePresence>
                </div>

                {/* Errors and actions */}
                <div className="px-6 pt-3 pb-6 sm:px-8 sm:pb-8">
                  {stepError && (
                    <p
                      role="alert"
                      className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-danger"
                    >
                      {current === "child"
                        ? t(childName.trim() ? "errors.class" : "errors.childName")
                        : current === "parent"
                          ? t(parentName.trim() ? "errors.consent" : "errors.parentName")
                          : t(
                              `errors.${current === "area" ? "locality" : current === "time" ? "slots" : current}`,
                            )}
                    </p>
                  )}
                  {submitError && current === "parent" && (
                    <div className="mb-3">
                      <Alert tone="danger">{submitError}</Alert>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="group inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-navy text-[16px] font-semibold text-white shadow-[0_14px_28px_-14px_rgb(16_20_38/0.8),inset_0_1px_0_rgb(255_255_255/0.12)] transition-[background-color,translate] duration-200 hover:-translate-y-px hover:bg-[#1b2140] disabled:opacity-60"
                  >
                    {busy ? t("submitting") : current === "parent" ? w("submit") : t("next")}
                    <ArrowRight
                      className="size-5 transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <RequestSummary rows={summaryRows} className="hidden lg:sticky lg:top-24 lg:block" />
      </div>
    </HomeMotion>
  );
}

function Question({
  title,
  hint,
  headingRef,
  groupId,
  children,
}: {
  title: string;
  hint?: string;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  groupId: string;
  children: ReactNode;
}) {
  return (
    <>
      <h2
        ref={headingRef}
        id={groupId}
        tabIndex={-1}
        className="font-display text-[1.7rem] leading-tight text-navy outline-none"
      >
        {title}
      </h2>
      {hint && <p className="mt-1.5 text-sm text-navy/55">{hint}</p>}
      <div className="mt-5">{children}</div>
    </>
  );
}
