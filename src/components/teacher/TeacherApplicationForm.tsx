"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { buttonClasses } from "@/components/ui/button-styles";
import { Chips, type Choice } from "@/components/ui/Chips";
import { Alert, Field, inputClass } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";
import { normalizeIndianPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

type Props = {
  subjects: Choice[];
  classes: Choice[];
  boards: Choice[];
  localities: Choice[];
  slots: Choice[];
  weekdays: Choice[];
  agreementVersion: string;
  agreementHref: string;
  defaultName: string;
};

const UPI = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function TeacherApplicationForm(props: Props) {
  const t = useTranslations("apply");
  const router = useRouter();
  const ids = { subjects: useId(), classes: useId(), boards: useId(), localities: useId(), modes: useId() };

  const [fullName, setFullName] = useState(props.defaultName);
  const [qualification, setQualification] = useState("");
  const [experience, setExperience] = useState("");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [boards, setBoards] = useState<string[]>([]);
  const [localities, setLocalities] = useState<string[]>([]);
  const [teachModes, setTeachModes] = useState<string[]>(["home"]);
  const teachesHome = teachModes.includes("home");
  const teachesOnline = teachModes.includes("online");
  const [availability, setAvailability] = useState<Record<string, string[]>>({});
  const [rate, setRate] = useState("");
  const [method, setMethod] = useState<"upi" | "bank">("upi");
  const [upiId, setUpiId] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [refs, setRefs] = useState([
    { name: "", phone: "" },
    { name: "", phone: "" },
  ]);
  const [agreement, setAgreement] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (list: string[], set: (v: string[]) => void) => (code: string) =>
    set(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);

  function toggleSlot(day: string, slot: string) {
    setAvailability((prev) => {
      const current = prev[day] ?? [];
      return { ...prev, [day]: current.includes(slot) ? current.filter((s) => s !== slot) : [...current, slot] };
    });
  }

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (!fullName.trim()) e.fullName = t("errors.required");
    if (qualification.trim().length < 2) e.qualification = t("errors.required");
    if (experience === "" || Number(experience) < 0 || Number(experience) > 60) e.experience = t("errors.required");
    if (!teachesHome && !teachesOnline) e.modes = t("errors.modes");
    if (!subjects.length || !classes.length || !boards.length || (teachesHome && !localities.length)) e.lists = t("errors.lists");
    if (!Object.values(availability).some((s) => s.length)) e.availability = t("errors.availability");
    if (method === "upi" && !UPI.test(upiId.trim())) e.payout = t("errors.upi");
    if (method === "bank" && (accountName.trim().length < 2 || !/^\d{9,18}$/.test(accountNumber.trim()) || !IFSC.test(ifsc.trim().toUpperCase())))
      e.payout = t("errors.bank");
    if (refs.some((r) => !r.name.trim() || !normalizeIndianPhone(r.phone))) e.references = t("errors.references");
    if (!agreement) e.agreement = t("errors.agreement");
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitError(null);
    if (!validate()) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/teacher/apply", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName,
          qualification,
          experienceYears: Number(experience),
          subjects,
          classes,
          boards,
          localities: teachesHome ? localities : [],
          teachesHome,
          teachesOnline,
          availability: Object.fromEntries(Object.entries(availability).filter(([, s]) => s.length)),
          rateRupees: rate ? Number(rate) : undefined,
          payout:
            method === "upi"
              ? { method, upiId: upiId.trim() }
              : { method, accountName: accountName.trim(), accountNumber: accountNumber.trim(), ifsc: ifsc.trim().toUpperCase() },
          references: refs,
          agreement,
          agreementVersion: props.agreementVersion,
        }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (response.ok && data?.ok) {
        router.replace("/teacher");
        router.refresh();
        return;
      }
      if (data?.error === "not_logged_in") {
        router.replace("/login?next=/teach/apply");
        return;
      }
      const known = ["parent_account", "already_applied", "agreement_outdated", "not_configured", "invalid"] as const;
      const code = known.find((k) => k === data?.error) ?? "generic";
      setSubmitError(t(`errors.${code}`));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setSubmitError(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("subtitle")}</p>
      </div>
      {submitError && <Alert tone="danger">{submitError}</Alert>}

      <Field label={t("fullName")} htmlFor="fullName" error={errors.fullName}>
        <input id="fullName" className={inputClass} value={fullName} maxLength={80} autoComplete="name" onChange={(e) => setFullName(e.target.value)} />
      </Field>
      <Field label={t("qualification")} htmlFor="qualification" error={errors.qualification}>
        <input
          id="qualification"
          className={inputClass}
          value={qualification}
          maxLength={200}
          placeholder={t("qualificationPlaceholder")}
          onChange={(e) => setQualification(e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("experience")} htmlFor="experience" error={errors.experience}>
          <input id="experience" type="number" inputMode="numeric" min={0} max={60} className={inputClass} value={experience} onChange={(e) => setExperience(e.target.value)} />
        </Field>
        <Field label={t("rate")} htmlFor="rate">
          <input id="rate" type="number" inputMode="numeric" min={0} max={100000} className={inputClass} value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
      </div>

      <Field label={t("modes")} hint={t("modesHint")} error={errors.modes}>
        <span id={ids.modes} className="sr-only">{t("modes")}</span>
        <Chips
          options={[
            { code: "home", label: t("modeHome") },
            { code: "online", label: t("modeOnline") },
          ]}
          selected={teachModes}
          onToggle={toggle(teachModes, setTeachModes)}
          labelledBy={ids.modes}
          multiple
        />
      </Field>

      <div className="space-y-4">
        {errors.lists && <Alert tone="danger">{errors.lists}</Alert>}
        <Field label={t("subjects")}>
          <span id={ids.subjects} className="sr-only">{t("subjects")}</span>
          <Chips options={props.subjects} selected={subjects} onToggle={toggle(subjects, setSubjects)} labelledBy={ids.subjects} multiple />
        </Field>
        <Field label={t("classes")}>
          <span id={ids.classes} className="sr-only">{t("classes")}</span>
          <Chips options={props.classes} selected={classes} onToggle={toggle(classes, setClasses)} labelledBy={ids.classes} multiple />
        </Field>
        <Field label={t("boards")}>
          <span id={ids.boards} className="sr-only">{t("boards")}</span>
          <Chips options={props.boards} selected={boards} onToggle={toggle(boards, setBoards)} labelledBy={ids.boards} multiple />
        </Field>
        {teachesHome && (
          <Field label={t("localities")}>
            <span id={ids.localities} className="sr-only">{t("localities")}</span>
            <Chips options={props.localities} selected={localities} onToggle={toggle(localities, setLocalities)} labelledBy={ids.localities} multiple />
          </Field>
        )}
      </div>

      <Field label={t("availability")} hint={t("availabilityHint")} error={errors.availability}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[20rem] border-separate border-spacing-1 text-sm">
            <thead>
              <tr>
                <th />
                {props.slots.map((s) => (
                  <th key={s.code} className="px-1 font-semibold text-muted">
                    {s.label.split(" ")[0]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.weekdays.map((day) => (
                <tr key={day.code}>
                  <th className="pr-2 text-left font-semibold">{day.label}</th>
                  {props.slots.map((slot) => {
                    const on = (availability[day.code] ?? []).includes(slot.code);
                    return (
                      <td key={slot.code}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`${day.label} ${slot.label}`}
                          onClick={() => toggleSlot(day.code, slot.code)}
                          className={cn("h-11 w-full rounded-xl ring-1", on ? "bg-brand-600 ring-brand-600" : "bg-white ring-line")}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Field>

      <fieldset className="space-y-3 rounded-2xl bg-canvas p-4">
        <legend className="px-1 font-bold">{t("payoutTitle")}</legend>
        <Chips
          options={[
            { code: "upi", label: t("upi") },
            { code: "bank", label: t("bank") },
          ]}
          selected={[method]}
          onToggle={(c) => setMethod(c as "upi" | "bank")}
          labelledBy="payout-method"
          multiple={false}
        />
        {method === "upi" ? (
          <Field label={t("upiId")} htmlFor="upiId">
            <input id="upiId" className={inputClass} value={upiId} placeholder={t("upiPlaceholder")} autoComplete="off" onChange={(e) => setUpiId(e.target.value)} />
          </Field>
        ) : (
          <>
            <Field label={t("accountName")} htmlFor="accountName">
              <input id="accountName" className={inputClass} value={accountName} onChange={(e) => setAccountName(e.target.value)} />
            </Field>
            <Field label={t("accountNumber")} htmlFor="accountNumber">
              <input id="accountNumber" inputMode="numeric" className={inputClass} value={accountNumber} autoComplete="off" onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field label={t("ifsc")} htmlFor="ifsc">
              <input id="ifsc" className={`${inputClass} uppercase`} value={ifsc} maxLength={11} onChange={(e) => setIfsc(e.target.value)} />
            </Field>
          </>
        )}
        {errors.payout && <Alert tone="danger">{errors.payout}</Alert>}
        <p className="text-sm text-muted">{t("bankNote")}</p>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="font-bold">{t("referencesTitle")}</legend>
        <p className="text-sm text-muted">{t("referencesHint")}</p>
        {refs.map((ref, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-2">
            <Field label={t("refName", { n: i + 1 })} htmlFor={`ref-name-${i}`}>
              <input
                id={`ref-name-${i}`}
                className={inputClass}
                value={ref.name}
                maxLength={120}
                onChange={(e) => setRefs(refs.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))}
              />
            </Field>
            <Field label={t("refPhone", { n: i + 1 })} htmlFor={`ref-phone-${i}`}>
              <input
                id={`ref-phone-${i}`}
                type="tel"
                inputMode="numeric"
                className={inputClass}
                value={ref.phone}
                maxLength={14}
                onChange={(e) => setRefs(refs.map((r, j) => (j === i ? { ...r, phone: e.target.value } : r)))}
              />
            </Field>
          </div>
        ))}
        {errors.references && <Alert tone="danger">{errors.references}</Alert>}
      </fieldset>

      <label className="flex gap-3 rounded-2xl bg-canvas p-4">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-brand-600" checked={agreement} onChange={(e) => setAgreement(e.target.checked)} />
        <span className="text-sm">
          {t.rich("agreement", {
            link: (chunks) => (
              <a href={props.agreementHref} target="_blank" className="font-semibold text-brand-700 underline">
                {chunks}
              </a>
            ),
          })}
        </span>
      </label>
      {errors.agreement && <Alert tone="danger">{errors.agreement}</Alert>}

      <button type="submit" disabled={busy} className={buttonClasses({ full: true })}>
        {busy ? t("submitting") : t("submit")}
      </button>
    </form>
  );
}
