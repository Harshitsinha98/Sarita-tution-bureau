"use client";

import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  LoaderCircle,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Chips, type Choice } from "@/components/ui/Chips";
import { Link, useRouter } from "@/i18n/navigation";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  isDocStep,
  latestByType,
  resumeStep,
  visibleSteps,
  type DocSummary,
  type Step,
  type StepId,
  type StepSection,
} from "@/lib/teacher-onboarding";
import { IFSC_PATTERN, UPI_PATTERN } from "@/lib/validation/teacher";
import { cn } from "@/lib/utils";
import { LivenessStep } from "./LivenessStep";
import { UploadStep } from "./UploadStep";

export type SavedDetails = {
  qualification: string;
  experienceYears: number | null;
  subjects: string[];
  classes: string[];
  boards: string[];
  localities: string[];
  teachesHome: boolean;
  teachesOnline: boolean;
  availability: Record<string, string[]>;
  rateRupees: number | null;
  references: { name: string; phone: string }[];
};

type Props = {
  subjects: Choice[];
  classes: Choice[];
  boards: Choice[];
  localities: Choice[];
  slots: Choice[];
  weekdays: Choice[];
  agreementVersion: string;
  agreementHref: string;
  feeRupees: number;
  paymentsLive: boolean;
  /** "fix": only the documents the admin rejected, after the application was submitted. */
  mode: "new" | "fix";
  initial: {
    started: boolean;
    fullName: string;
    graduationStatus: "completed" | "pursuing" | null;
    details: SavedDetails | null;
    payoutLast4: string | null;
    docs: DocSummary[];
    previousRejection: string | null;
  };
};

type Refs = { name: string; phone: string }[];
const STORE = "sarita-teacher-form-v2";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open(): void;
      on(event: string, cb: (r: unknown) => void): void;
    };
  }
}

function loadCheckout(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export function TeacherOnboarding(props: Props) {
  const t = useTranslations("onboard");
  const router = useRouter();
  const d0 = props.initial.details;

  const [fullName, setFullName] = useState(props.initial.fullName);
  const [docs, setDocs] = useState<DocSummary[]>(props.initial.docs);
  const [graduationStatus, setGraduationStatus] = useState(props.initial.graduationStatus);
  const [subjects, setSubjects] = useState<string[]>(d0?.subjects ?? []);
  const [classes, setClasses] = useState<string[]>(d0?.classes ?? []);
  const [boards, setBoards] = useState<string[]>(d0?.boards ?? []);
  const [modes, setModes] = useState<string[]>(
    d0 ? ([d0.teachesHome && "home", d0.teachesOnline && "online"].filter(Boolean) as string[]) : ["home"],
  );
  const [localities, setLocalities] = useState<string[]>(d0?.localities ?? []);
  const [availability, setAvailability] = useState<Record<string, string[]>>(d0?.availability ?? {});
  const [qualification, setQualification] = useState(d0?.qualification ?? "");
  const [experience, setExperience] = useState(d0?.experienceYears != null ? String(d0.experienceYears) : "");
  const [rate, setRate] = useState(d0?.rateRupees != null ? String(d0.rateRupees) : "");
  const [payoutMethod, setPayoutMethod] = useState<"keep" | "upi" | "bank">(
    props.initial.payoutLast4 ? "keep" : "upi",
  );
  const [upiId, setUpiId] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [refs, setRefs] = useState<Refs>(
    d0?.references.length === 2
      ? d0.references
      : [
          { name: "", phone: "" },
          { name: "", phone: "" },
        ],
  );
  const [agreement, setAgreement] = useState(false);
  const [savedHash, setSavedHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<null | "paid" | "waived" | "fixed">(null);

  const teachesHome = modes.includes("home");
  const steps = useMemo<Step[]>(() => {
    const all = visibleSteps(teachesHome);
    if (props.mode === "fix") {
      const rejected = new Set(
        docs.filter((d) => d.review_status === "rejected").map((d) => d.type as string),
      );
      const { latest } = latestByType(props.initial.docs);
      return all.filter(
        (s) => isDocStep(s.id) && (latest.get(s.id)?.review_status === "rejected" || rejected.has(s.id)),
      );
    }
    return all;
  }, [teachesHome, props.mode, props.initial.docs, docs]);

  const detailsJson = JSON.stringify({
    fullName,
    qualification,
    experience,
    subjects,
    classes,
    boards,
    modes,
    localities,
    availability,
    rate,
    payoutMethod,
    upiId,
    accountName,
    accountNumber,
    ifsc,
    refs,
  });
  const detailsSaved = savedHash === detailsJson;

  const [index, setIndex] = useState(() =>
    props.mode === "fix"
      ? 0
      : resumeStep(visibleSteps(teachesHome), {
          started: props.initial.started,
          docs: props.initial.docs,
          detailsSaved: false,
        }),
  );
  const step = steps[Math.min(index, steps.length - 1)]!;

  // Answers survive a reload on this phone (never the bank details). Read after the first paint
  // so the server-rendered HTML and the first client render match.
  useEffect(() => {
    if (d0) return;
    const frame = requestAnimationFrame(() => {
      let saved: Partial<Record<string, unknown>> | null = null;
      try {
        saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
      } catch {
        return;
      }
      if (!saved) return;
      if (Array.isArray(saved.subjects)) setSubjects(saved.subjects as string[]);
      if (Array.isArray(saved.classes)) setClasses(saved.classes as string[]);
      if (Array.isArray(saved.boards)) setBoards(saved.boards as string[]);
      if (Array.isArray(saved.modes)) setModes(saved.modes as string[]);
      if (Array.isArray(saved.localities)) setLocalities(saved.localities as string[]);
      if (saved.availability && typeof saved.availability === "object")
        setAvailability(saved.availability as Record<string, string[]>);
      if (typeof saved.qualification === "string") setQualification(saved.qualification);
      if (typeof saved.experience === "string") setExperience(saved.experience);
      if (typeof saved.rate === "string") setRate(saved.rate);
      if (Array.isArray(saved.refs)) setRefs(saved.refs as Refs);
    });
    return () => cancelAnimationFrame(frame);
  }, [d0]);
  useEffect(() => {
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify({
          subjects,
          classes,
          boards,
          modes,
          localities,
          availability,
          qualification,
          experience,
          rate,
          refs,
        }),
      );
    } catch {
      // Private mode: nothing to keep.
    }
  }, [subjects, classes, boards, modes, localities, availability, qualification, experience, rate, refs]);

  useEffect(() => {
    if (!submitted) return;
    try {
      localStorage.removeItem(STORE);
    } catch {
      // Nothing to clear.
    }
  }, [submitted]);

  const { latest, multi } = latestByType(docs);
  const docOk = (id: StepId) => {
    const d = latest.get(id as never);
    return Boolean(d && d.review_status !== "rejected");
  };
  const addDoc = (d: DocSummary) => setDocs((prev) => [d, ...prev]);
  const toggle = (list: string[], set: (v: string[]) => void) => (code: string) =>
    set(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);

  const payoutValid =
    payoutMethod === "keep" ||
    (payoutMethod === "upi" && UPI_PATTERN.test(upiId.trim())) ||
    (payoutMethod === "bank" &&
      accountName.trim().length >= 2 &&
      /^\d{9,18}$/.test(accountNumber.trim()) &&
      IFSC_PATTERN.test(ifsc.trim().toUpperCase()));
  const refsValid = refs.every((r) => r.name.trim() && normalizeIndianPhone(r.phone));

  function canContinue(): boolean {
    switch (step.id) {
      case "name":
        return fullName.trim().length >= 2;
      case "graduation":
        return Boolean(graduationStatus) && docOk("graduation");
      case "subjects":
        return subjects.length > 0;
      case "classes":
        return classes.length > 0;
      case "boards":
        return boards.length > 0;
      case "modes":
        return modes.length > 0;
      case "areas":
        return localities.length > 0;
      case "availability":
        return Object.values(availability).some((s) => s.length);
      case "experience":
        return (
          qualification.trim().length >= 2 &&
          experience !== "" &&
          Number(experience) >= 0 &&
          Number(experience) <= 60
        );
      case "rate":
        return rate === "" || (Number(rate) >= 0 && Number(rate) <= 100000);
      case "payout":
        return payoutValid;
      case "references":
        return refsValid;
      case "agreement":
        return agreement;
      case "payment":
        return true;
      default:
        return isDocStep(step.id) ? (step.optional ? true : docOk(step.id)) : true;
    }
  }

  const next = () => {
    setError(null);
    if (index >= steps.length - 1 && props.mode === "fix") setSubmitted("fixed");
    else setIndex((i) => Math.min(i + 1, steps.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function post(
    url: string,
    body?: unknown,
  ): Promise<{ ok?: boolean; error?: string } & Record<string, unknown>> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null);
    return ((await res?.json().catch(() => null)) ?? { ok: false, error: "network" }) as {
      ok?: boolean;
      error?: string;
    };
  }

  async function saveDetails(): Promise<boolean> {
    const r = await post("/api/teacher/apply", {
      fullName,
      qualification,
      experienceYears: Number(experience),
      subjects,
      classes,
      boards,
      localities: teachesHome ? localities : [],
      teachesHome,
      teachesOnline: modes.includes("online"),
      availability: Object.fromEntries(Object.entries(availability).filter(([, s]) => s.length)),
      rateRupees: rate ? Number(rate) : undefined,
      payout:
        payoutMethod === "keep"
          ? { method: "keep" }
          : payoutMethod === "upi"
            ? { method: "upi", upiId: upiId.trim() }
            : {
                method: "bank",
                accountName: accountName.trim(),
                accountNumber: accountNumber.trim(),
                ifsc: ifsc.trim().toUpperCase(),
              },
      references: refs,
      agreement: true,
      agreementVersion: props.agreementVersion,
    });
    if (r.ok) {
      setSavedHash(detailsJson);
      if (payoutMethod !== "keep") setPayoutMethod("keep");
      return true;
    }
    const known = [
      "parent_account",
      "already_applied",
      "agreement_outdated",
      "not_configured",
      "invalid",
      "not_logged_in",
    ] as const;
    setError(t(`errors.${known.find((k) => k === r.error) ?? "generic"}`));
    return false;
  }

  async function pay() {
    setError(null);
    const r = (await post("/api/teacher/fee/order")) as {
      ok?: boolean;
      error?: string;
      waived?: boolean;
      alreadySubmitted?: boolean;
      order?: { id: string; amount: number; currency: string };
      keyId?: string;
      prefill?: { name: string; contact: string };
      missing?: string[];
    };
    if (!r.ok) {
      setError(
        r.error === "documents_missing"
          ? t("errors.documents_missing")
          : r.error === "details_missing"
            ? t("errors.details_missing")
            : t("errors.generic"),
      );
      return;
    }
    if (r.waived || r.alreadySubmitted) {
      setSubmitted(r.waived ? "waived" : "paid");
      return;
    }
    if (!(await loadCheckout()) || !window.Razorpay || !r.order || !r.keyId) {
      setError(t("errors.checkout"));
      return;
    }
    await new Promise<void>((resolve) => {
      const rzp = new window.Razorpay!({
        key: r.keyId,
        amount: r.order!.amount,
        currency: r.order!.currency,
        order_id: r.order!.id,
        name: "Sarita Tuition Bureau",
        description: t("payment.description"),
        prefill: r.prefill,
        theme: { color: "#F26A21" },
        modal: { ondismiss: () => resolve() },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const v = await post("/api/teacher/fee/verify", {
            orderId: resp.razorpay_order_id,
            paymentId: resp.razorpay_payment_id,
            signature: resp.razorpay_signature,
          });
          if (v.ok) setSubmitted("paid");
          else setError(t("errors.verify"));
          resolve();
        },
      });
      rzp.on("payment.failed", () => {
        setError(t("errors.paymentFailed"));
      });
      rzp.open();
    });
  }

  async function onContinue() {
    if (!canContinue() || busy) return;
    setBusy(true);
    try {
      if (step.id === "name") {
        const r = await post("/api/teacher/onboarding/start", { fullName: fullName.trim() });
        if (!r.ok) {
          if (r.error === "not_logged_in") return router.replace("/login?next=/teach/apply");
          const known = ["parent_account", "already_applied", "invalid"] as const;
          setError(t(`errors.${known.find((k) => k === r.error) ?? "generic"}`));
          return;
        }
      }
      if (step.id === "agreement" && !detailsSaved && !(await saveDetails())) return;
      if (step.id === "payment") {
        if (!detailsSaved && !(await saveDetails())) return;
        await pay();
        return;
      }
      next();
    } finally {
      setBusy(false);
    }
  }

  // ---- Done -------------------------------------------------------------------------------
  if (submitted) {
    return (
      <div className="animate-rise px-1 pt-10 text-center">
        <div className="mx-auto grid size-20 place-items-center rounded-full bg-green-50 ring-8 ring-green-50/60">
          <CheckCircle2 className="size-10 text-green-600" aria-hidden="true" />
        </div>
        <h1 className="mt-6 font-display text-3xl font-semibold tracking-tight text-navy">
          {t(`done.${submitted}.title`)}
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-navy/65">{t(`done.${submitted}.body`)}</p>
        <Link
          href="/teacher"
          className="mt-8 inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-navy px-6 font-semibold text-white"
        >
          {t("done.open")}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const sections: StepSection[] = ["identity", "education", "teaching", "finish"];
  const position = steps.indexOf(step);
  const percent = Math.round(((position + 1) / steps.length) * 100);
  const isOptionalEmpty =
    isDocStep(step.id) &&
    step.optional &&
    !(step.id === "certificate" ? (multi.get("certificate")?.length ?? 0) : latest.get(step.id));

  // ---- Screens ----------------------------------------------------------------------------
  function body() {
    const id = step.id;
    if (id === "name")
      return (
        <div className="space-y-4">
          {props.initial.previousRejection && (
            <p className="rounded-2xl bg-marigold-50 p-4 text-sm text-marigold-600 ring-1 ring-marigold-100">
              {t("previousRejection", { reason: props.initial.previousRejection })}
            </p>
          )}
          <input
            autoFocus
            value={fullName}
            maxLength={80}
            autoComplete="name"
            onChange={(e) => setFullName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onContinue()}
            placeholder={t("steps.name.placeholder")}
            className="h-16 w-full rounded-2xl border-0 bg-white px-5 text-xl font-medium text-navy ring-1 ring-line outline-none placeholder:text-navy/30 focus:ring-2 focus:ring-saffron"
          />
          <ul className="grid gap-2 pt-2 text-sm text-navy/70">
            {(["what1", "what2", "what3"] as const).map((k, i) => (
              <li
                key={k}
                className="flex items-center gap-3 rounded-xl bg-white/70 px-3 py-2.5 ring-1 ring-mist"
              >
                <span className="grid size-7 place-items-center rounded-full bg-lavender text-xs font-semibold text-navy">
                  {i + 1}
                </span>
                {t(`steps.name.${k}`)}
              </li>
            ))}
          </ul>
          <p className="flex items-center gap-2 text-xs text-navy/50">
            <Lock className="size-3.5" aria-hidden="true" />
            {t("privacy")}
          </p>
        </div>
      );
    if (id === "liveness_video")
      return <LivenessStep doc={latest.get("liveness_video")} onUploaded={addDoc} />;
    if (id === "graduation")
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(["completed", "pursuing"] as const).map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={graduationStatus === g}
                onClick={() => setGraduationStatus(g)}
                className={cn(
                  "min-h-16 rounded-2xl px-3 text-sm font-semibold ring-1 transition",
                  graduationStatus === g ? "bg-navy text-white ring-navy" : "bg-white text-navy ring-line",
                )}
              >
                {t(`steps.graduation.${g}`)}
              </button>
            ))}
          </div>
          {graduationStatus && (
            <UploadStep
              type="graduation"
              docs={latest.get("graduation") ? [latest.get("graduation")!] : []}
              extra={{ graduationStatus }}
              onUploaded={addDoc}
            />
          )}
        </div>
      );
    if (id === "certificate")
      return (
        <UploadStep
          type="certificate"
          multiple
          docs={multi.get("certificate") ?? []}
          onUploaded={addDoc}
          onDeleted={(docId) => setDocs((prev) => prev.filter((d) => d.id !== docId))}
        />
      );
    if (isDocStep(id))
      return <UploadStep type={id} docs={latest.get(id) ? [latest.get(id)!] : []} onUploaded={addDoc} />;

    const chips = (options: Choice[], selected: string[], set: (v: string[]) => void) => (
      <Chips
        options={options}
        selected={selected}
        onToggle={toggle(selected, set)}
        labelledBy={`q-${id}`}
        multiple
      />
    );
    if (id === "subjects") return chips(props.subjects, subjects, setSubjects);
    if (id === "classes") return chips(props.classes, classes, setClasses);
    if (id === "boards") return chips(props.boards, boards, setBoards);
    if (id === "areas") return chips(props.localities, localities, setLocalities);
    if (id === "modes")
      return (
        <div className="grid gap-3">
          {(["home", "online"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={modes.includes(m)}
              onClick={() => toggle(modes, setModes)(m)}
              className={cn(
                "flex min-h-20 items-center justify-between rounded-2xl px-5 text-left ring-1 transition",
                modes.includes(m) ? "bg-navy text-white ring-navy" : "bg-white text-navy ring-line",
              )}
            >
              <span>
                <span className="block font-semibold">{t(`steps.modes.${m}`)}</span>
                <span className={cn("text-sm", modes.includes(m) ? "text-white/70" : "text-navy/55")}>
                  {t(`steps.modes.${m}Hint`)}
                </span>
              </span>
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full ring-2",
                  modes.includes(m) ? "bg-saffron ring-saffron" : "ring-mist",
                )}
              >
                {modes.includes(m) && <CheckCircle2 className="size-4 text-white" aria-hidden="true" />}
              </span>
            </button>
          ))}
        </div>
      );
    if (id === "availability")
      return (
        <div className="space-y-3">
          {props.weekdays.map((day) => (
            <div key={day.code} className="rounded-2xl bg-white p-3 ring-1 ring-line">
              <p className="mb-2 text-sm font-semibold text-navy">{day.label}</p>
              <div className="flex flex-wrap gap-2">
                {props.slots.map((slot) => {
                  const on = availability[day.code]?.includes(slot.code) ?? false;
                  return (
                    <button
                      key={slot.code}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setAvailability((prev) => {
                          const cur = prev[day.code] ?? [];
                          return {
                            ...prev,
                            [day.code]: on ? cur.filter((s) => s !== slot.code) : [...cur, slot.code],
                          };
                        })
                      }
                      className={cn(
                        "min-h-10 rounded-full px-3 text-sm font-medium ring-1 transition",
                        on ? "bg-navy text-white ring-navy" : "bg-paper text-navy/75 ring-mist",
                      )}
                    >
                      {slot.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      );
    const input =
      "h-14 w-full rounded-2xl border-0 bg-white px-4 text-base text-navy ring-1 ring-line outline-none placeholder:text-navy/30 focus:ring-2 focus:ring-saffron";
    const label = "mb-1.5 block text-sm font-semibold text-navy";
    if (id === "experience")
      return (
        <div className="space-y-4">
          <label className="block">
            <span className={label}>{t("steps.experience.qualification")}</span>
            <input
              value={qualification}
              maxLength={200}
              onChange={(e) => setQualification(e.target.value)}
              placeholder={t("steps.experience.qualificationPlaceholder")}
              className={input}
            />
          </label>
          <label className="block">
            <span className={label}>{t("steps.experience.years")}</span>
            <input
              value={experience}
              inputMode="numeric"
              maxLength={2}
              onChange={(e) => setExperience(e.target.value.replace(/\D/g, ""))}
              placeholder="0"
              className={input}
            />
          </label>
        </div>
      );
    if (id === "rate")
      return (
        <label className="block">
          <span className="relative block">
            <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-xl font-semibold text-navy/40">
              ₹
            </span>
            <input
              value={rate}
              inputMode="numeric"
              maxLength={6}
              onChange={(e) => setRate(e.target.value.replace(/\D/g, ""))}
              placeholder="3000"
              className={`${input} h-16 pl-10 text-xl font-semibold`}
            />
          </span>
          <span className="mt-2 block text-sm text-navy/55">{t("steps.rate.hint")}</span>
        </label>
      );
    if (id === "payout")
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-1 ring-1 ring-line">
            {(["upi", "bank"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={payoutMethod === m}
                onClick={() => setPayoutMethod(m)}
                className={cn(
                  "min-h-12 rounded-xl text-sm font-semibold transition",
                  payoutMethod === m ? "bg-navy text-white" : "text-navy/70",
                )}
              >
                {t(`steps.payout.${m}`)}
              </button>
            ))}
          </div>
          {payoutMethod === "keep" && (
            <p className="flex items-center gap-2 rounded-2xl bg-green-50 p-4 text-sm text-green-700 ring-1 ring-green-100">
              <ShieldCheck className="size-5" aria-hidden="true" />
              {t("steps.payout.saved", { last4: props.initial.payoutLast4 ?? "" })}
            </p>
          )}
          {payoutMethod === "upi" && (
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              autoCapitalize="none"
              placeholder={t("steps.payout.upiPlaceholder")}
              className={input}
            />
          )}
          {payoutMethod === "bank" && (
            <div className="space-y-3">
              <input
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder={t("steps.payout.accountName")}
                className={input}
              />
              <input
                value={accountNumber}
                inputMode="numeric"
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                placeholder={t("steps.payout.accountNumber")}
                className={input}
              />
              <input
                value={ifsc}
                onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                placeholder={t("steps.payout.ifsc")}
                className={input}
              />
            </div>
          )}
          <p className="flex items-center gap-2 text-xs text-navy/50">
            <Lock className="size-3.5" aria-hidden="true" />
            {t("steps.payout.encrypted")}
          </p>
        </div>
      );
    if (id === "references")
      return (
        <div className="space-y-4">
          {refs.map((r, i) => (
            <div key={i} className="space-y-2 rounded-2xl bg-white p-3 ring-1 ring-line">
              <p className="text-sm font-semibold text-navy">{t("steps.references.n", { n: i + 1 })}</p>
              <input
                value={r.name}
                onChange={(e) => setRefs(refs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                placeholder={t("steps.references.name")}
                className={input}
              />
              <input
                value={r.phone}
                inputMode="tel"
                onChange={(e) => setRefs(refs.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))}
                placeholder={t("steps.references.phone")}
                className={input}
              />
            </div>
          ))}
        </div>
      );
    if (id === "agreement")
      return (
        <div className="space-y-4">
          <ul className="divide-y divide-mist rounded-2xl bg-white ring-1 ring-line">
            {[
              [t("summary.name"), fullName],
              [
                t("summary.subjects"),
                props.subjects
                  .filter((c) => subjects.includes(c.code))
                  .map((c) => c.label)
                  .join(", "),
              ],
              [
                t("summary.classes"),
                props.classes
                  .filter((c) => classes.includes(c.code))
                  .map((c) => c.label)
                  .join(", "),
              ],
              [t("summary.modes"), modes.map((m) => t(`steps.modes.${m as "home"}`)).join(" · ")],
              [t("summary.documents"), t("summary.documentsCount", { n: docs.length })],
            ].map(([k, v]) => (
              <li key={k} className="flex justify-between gap-4 px-4 py-3 text-sm">
                <span className="text-navy/55">{k}</span>
                <span className="text-right font-medium text-navy">{v || "—"}</span>
              </li>
            ))}
          </ul>
          <label className="flex cursor-pointer gap-3 rounded-2xl bg-white p-4 ring-1 ring-line">
            <input
              type="checkbox"
              checked={agreement}
              onChange={(e) => setAgreement(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-saffron"
            />
            <span className="text-sm text-navy/80">
              {t.rich("steps.agreement.text", {
                link: (chunks) => (
                  <a
                    href={props.agreementHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-saffron-ink underline"
                  >
                    {chunks}
                  </a>
                ),
              })}
            </span>
          </label>
        </div>
      );
    // payment
    return (
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-[1.75rem] bg-navy p-6 text-white shadow-[0_30px_60px_-34px_rgb(16_20_38/0.95)]">
          <div
            aria-hidden="true"
            className="absolute -right-16 -top-20 size-56 rounded-full bg-[radial-gradient(closest-side,rgb(242_106_33/0.45),transparent)]"
          />
          <p className="text-sm text-white/65">{t("payment.label")}</p>
          <p className="mt-1 font-display text-5xl font-semibold tracking-tight">₹{props.feeRupees}</p>
          <p className="mt-1 text-sm text-white/65">{t("payment.oneTime")}</p>
          <ul className="mt-5 space-y-2 text-sm">
            {(["b1", "b2", "b3"] as const).map((k) => (
              <li key={k} className="flex items-center gap-2">
                <BadgeCheck className="size-4 text-saffron" aria-hidden="true" />
                {t(`payment.${k}`)}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-center text-xs text-navy/50">
          {props.paymentsLive ? t("payment.secure") : t("payment.notLive")}
        </p>
      </div>
    );
  }

  const title = t(`steps.${step.id}.title` as "steps.name.title");
  const hint = t.has(`steps.${step.id}.hint` as "steps.name.hint")
    ? t(`steps.${step.id}.hint` as "steps.name.hint")
    : null;
  const cta =
    step.id === "payment"
      ? t("payment.cta", { amount: props.feeRupees })
      : step.id === "agreement"
        ? t("saveContinue")
        : isOptionalEmpty
          ? t("skip")
          : props.mode === "fix" && index === steps.length - 1
            ? t("finishFix")
            : t("continue");

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col">
      <header className="sticky top-0 z-10 -mx-4 bg-paper/85 px-4 pb-3 pt-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={position === 0 || busy}
            className="grid size-10 place-items-center rounded-full bg-white text-navy ring-1 ring-line disabled:opacity-30"
            aria-label={t("back")}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </button>
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs font-medium text-navy/55">
              <span>{props.mode === "fix" ? t("fixTitle") : t(`sections.${step.section}`)}</span>
              <span className="tabular-nums">
                {position + 1} / {steps.length}
              </span>
            </div>
            <div className="mt-1.5 flex gap-1" aria-hidden="true">
              {props.mode === "fix" ? (
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-mist">
                  <div
                    className="h-full rounded-full bg-saffron transition-[width] duration-500"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              ) : (
                sections.map((s) => {
                  const inSection = steps.filter((x) => x.section === s);
                  const doneHere = inSection.filter((x) => steps.indexOf(x) <= position).length;
                  return (
                    <div key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-mist">
                      <div
                        className="h-full rounded-full bg-saffron transition-[width] duration-500"
                        style={{ width: `${inSection.length ? (doneHere / inSection.length) * 100 : 0}%` }}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </header>

      <main key={step.id} className="flex-1 animate-rise pb-32 pt-4">
        <h1
          id={`q-${step.id}`}
          className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-navy"
        >
          {title}
        </h1>
        {hint && <p className="mt-2 text-[15px] leading-relaxed text-navy/60">{hint}</p>}
        {step.optional && (
          <span className="mt-2 inline-block rounded-full bg-lavender px-2.5 py-0.5 text-xs font-semibold text-navy/70">
            {t("optional")}
          </span>
        )}
        <div className="mt-6">{body()}</div>
        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-danger">
            {error}
          </p>
        )}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-mist bg-paper/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-md">
          <button
            type="button"
            onClick={onContinue}
            disabled={!canContinue() || busy}
            className={cn(
              "flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold transition active:scale-[0.99] disabled:opacity-40",
              step.id === "payment"
                ? "bg-saffron text-white shadow-[0_16px_34px_-16px_rgb(242_106_33/0.9)]"
                : "bg-navy text-white",
            )}
          >
            {busy && <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />}
            {cta}
            {!busy && step.id !== "payment" && <ArrowRight className="size-4" aria-hidden="true" />}
          </button>
        </div>
      </footer>
    </div>
  );
}
