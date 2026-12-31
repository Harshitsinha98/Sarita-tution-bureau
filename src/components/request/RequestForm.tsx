"use client";

import { ArrowRight, CheckCircle2, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { PhoneLoginForm } from "@/components/auth/PhoneLoginForm";
import { readUtm } from "@/components/UtmCapture";
import { buttonClasses } from "@/components/ui/button-styles";
import { Chips } from "@/components/ui/Chips";
import { Alert, Field, inputClass } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import type { RequestMode, TeachingMode } from "@/lib/domain";
import { needsLocality, requestModesForClass } from "@/lib/modes";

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

type Errors = Partial<
  Record<
    | "parentName"
    | "childName"
    | "class"
    | "mode"
    | "board"
    | "subjects"
    | "locality"
    | "slots"
    | "budget"
    | "consent",
    true
  >
>;

export function RequestForm(props: Props) {
  const t = useTranslations("request");
  const ids = { mode: useId(), board: useId(), subjects: useId(), slots: useId(), budget: useId() };

  const [step, setStep] = useState<"details" | "phone" | "done">("details");
  const [parentName, setParentName] = useState(props.defaultParentName);
  const [childName, setChildName] = useState("");
  const [classCode, setClassCode] = useState(props.initialClass ?? "");
  const [mode, setMode] = useState<RequestMode | "">(props.initialMode ?? "");
  const [board, setBoard] = useState("");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [localityId, setLocalityId] = useState("");
  const [localityText, setLocalityText] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [consent, setConsent] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const classModes = props.classes.find((c) => c.code === classCode)?.modes ?? [];
  const modeChoices = requestModesForClass(classModes);
  // A class taught one way only (e.g. class 1-5 home, 11-12 online) needs no choice.
  const effectiveMode: RequestMode | "" =
    modeChoices.length === 1 ? modeChoices[0]! : modeChoices.includes(mode as RequestMode) ? mode : "";
  const showLocality = effectiveMode === "" || needsLocality(effectiveMode);

  const toggle = (list: string[], set: (v: string[]) => void, code: string) =>
    set(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);

  function validate(): boolean {
    const next: Errors = {};
    if (!parentName.trim()) next.parentName = true;
    if (!childName.trim()) next.childName = true;
    if (!classCode) next.class = true;
    if (!board) next.board = true;
    if (subjects.length === 0) next.subjects = true;
    if (classCode && !effectiveMode) next.mode = true;
    if (showLocality && !localityId) next.locality = true;
    if (slots.length === 0) next.slots = true;
    if (!budget) next.budget = true;
    if (!consent) next.consent = true;
    setErrors(next);
    return Object.keys(next).length === 0;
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
        setStep("done");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (data?.error === "not_logged_in") {
        setStep("phone");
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
      setStep("details");
    } catch {
      setSubmitError(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  async function onDetailsSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    if (props.isLoggedInParent) await submit();
    else setStep("phone");
  }

  if (step === "done") {
    return (
      <div className="space-y-5 text-center">
        <CheckCircle2 className="mx-auto size-14 text-success" aria-hidden="true" />
        <h1 className="text-2xl font-bold">{t("doneTitle")}</h1>
        <p className="text-muted">{t("doneBody")}</p>
        <div className="flex flex-col gap-3">
          <Link href="/parent" className={buttonClasses({ full: true })}>
            {t("doneDashboard")}
          </Link>
          <a
            href={props.whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses({ variant: "secondary", full: true })}
          >
            <MessageCircle className="size-5 text-success" aria-hidden="true" />
            {t("doneWhatsapp")}
          </a>
        </div>
      </div>
    );
  }

  if (step === "phone") {
    return (
      <div className="space-y-4">
        <button
          type="button"
          className="text-sm font-semibold text-brand-700"
          onClick={() => setStep("details")}
        >
          ← {t("stepDetails")}
        </button>
        <h1 className="text-2xl font-bold">{t("stepPhone")}</h1>
        <p className="text-muted">{t("phoneIntro")}</p>
        {submitError && <Alert tone="danger">{submitError}</Alert>}
        <PhoneLoginForm embedded onVerified={submit} />
        {busy && <p className="text-center text-muted">{t("submitting")}</p>}
      </div>
    );
  }

  const err = (key: keyof Errors) => (errors[key] ? t(`errors.${key}`) : null);

  return (
    <form onSubmit={onDetailsSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("subtitle")}</p>
      </div>
      {submitError && <Alert tone="danger">{submitError}</Alert>}

      <Field label={t("parentName")} htmlFor="parentName" error={err("parentName")}>
        <input
          id="parentName"
          className={inputClass}
          value={parentName}
          maxLength={80}
          autoComplete="name"
          onChange={(e) => setParentName(e.target.value)}
        />
      </Field>

      <Field label={t("childName")} htmlFor="childName" hint={t("childNameHint")} error={err("childName")}>
        <input
          id="childName"
          className={inputClass}
          value={childName}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => setChildName(e.target.value)}
        />
      </Field>

      <Field label={t("class")} htmlFor="classCode" error={err("class")}>
        <select
          id="classCode"
          className={inputClass}
          value={classCode}
          onChange={(e) => setClassCode(e.target.value)}
        >
          <option value="">{t("chooseClass")}</option>
          {props.classes.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>

      {classCode && modeChoices.length > 1 && (
        <Field label={t("mode")} hint={t("modeHint")} error={err("mode")}>
          <span id={ids.mode} className="sr-only">
            {t("mode")}
          </span>
          <Chips
            options={modeChoices.map((m) => ({ code: m, label: t(`modeOption.${m}`) }))}
            selected={[effectiveMode]}
            onToggle={(c) => setMode(c as RequestMode)}
            labelledBy={ids.mode}
            multiple={false}
          />
        </Field>
      )}
      {classCode && modeChoices.length === 1 && (
        <Alert>{t(modeChoices[0] === "online" ? "onlyOnline" : "onlyHome")}</Alert>
      )}

      <Field label={t("board")} error={err("board")}>
        <span id={ids.board} className="sr-only">
          {t("board")}
        </span>
        <Chips
          options={props.boards}
          selected={[board]}
          onToggle={setBoard}
          labelledBy={ids.board}
          multiple={false}
        />
      </Field>

      <Field label={t("subjects")} hint={t("subjectsHint")} error={err("subjects")}>
        <span id={ids.subjects} className="sr-only">
          {t("subjects")}
        </span>
        <Chips
          options={props.subjects}
          selected={subjects}
          onToggle={(c) => toggle(subjects, setSubjects, c)}
          labelledBy={ids.subjects}
          multiple
        />
      </Field>

      {showLocality && (
        <>
          <Field label={t("locality")} htmlFor="locality" error={err("locality")}>
            <select
              id="locality"
              className={inputClass}
              value={localityId}
              onChange={(e) => setLocalityId(e.target.value)}
            >
              <option value="">{t("chooseLocality")}</option>
              {props.localities.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label={`${t("localityDetail")}`} htmlFor="localityText">
            <input
              id="localityText"
              className={inputClass}
              value={localityText}
              maxLength={120}
              placeholder={t("localityDetailPlaceholder")}
              onChange={(e) => setLocalityText(e.target.value)}
            />
          </Field>
        </>
      )}

      <Field label={t("slots")} hint={t("slotsHint")} error={err("slots")}>
        <span id={ids.slots} className="sr-only">
          {t("slots")}
        </span>
        <Chips
          options={props.slots}
          selected={slots}
          onToggle={(c) => toggle(slots, setSlots, c)}
          labelledBy={ids.slots}
          multiple
        />
      </Field>

      <Field label={t("budget")} error={err("budget")}>
        <span id={ids.budget} className="sr-only">
          {t("budget")}
        </span>
        <Chips
          options={props.budgets}
          selected={[budget]}
          onToggle={setBudget}
          labelledBy={ids.budget}
          multiple={false}
        />
      </Field>

      <div className="space-y-3 rounded-2xl bg-canvas p-4">
        <label className="flex gap-3">
          <input
            type="checkbox"
            className="mt-1 size-5 shrink-0 accent-brand-600"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span className="text-sm">
            {t("consent")}{" "}
            <span className="text-muted">
              {t.rich("consentLinks", {
                terms: (chunks) => (
                  <a
                    href={props.termsHref}
                    target="_blank"
                    className="font-semibold text-brand-700 underline"
                  >
                    {chunks}
                  </a>
                ),
                privacy: (chunks) => (
                  <a
                    href={props.privacyHref}
                    target="_blank"
                    className="font-semibold text-brand-700 underline"
                  >
                    {chunks}
                  </a>
                ),
              })}
            </span>
          </span>
        </label>
        {errors.consent && <Alert tone="danger">{t("errors.consent")}</Alert>}
        <label className="flex gap-3">
          <input
            type="checkbox"
            className="mt-1 size-5 shrink-0 accent-brand-600"
            checked={whatsappOptIn}
            onChange={(e) => setWhatsappOptIn(e.target.checked)}
          />
          <span className="text-sm">{t("whatsappOptIn")}</span>
        </label>
      </div>

      <button type="submit" disabled={busy} className={buttonClasses({ full: true })}>
        {busy ? t("submitting") : t("next")}
        <ArrowRight className="size-5" aria-hidden="true" />
      </button>
    </form>
  );
}
