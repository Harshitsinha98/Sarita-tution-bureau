"use client";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { buttonClasses } from "@/components/ui/button-styles";
import { useRouter } from "@/i18n/navigation";
import { OTP_LENGTH, OTP_RESEND_SECONDS } from "@/lib/config";
import { maskPhone, normalizeIndianPhone } from "@/lib/phone";
import { postJson, useAuthErrorMessage } from "./useAuthError";

const inputClasses =
  "w-full rounded-2xl bg-white px-4 text-lg ring-1 ring-line outline-none focus:ring-2 focus:ring-brand-500";

type Props = {
  /** Called after a successful OTP verification instead of navigating. */
  onVerified?: () => void | Promise<void>;
  /** Same-site path to open after login (default: the user's dashboard). */
  next?: string | null;
  /** Hide the big heading (when embedded in another form). */
  embedded?: boolean;
};

export function PhoneLoginForm({ onVerified, next, embedded = false }: Props = {}) {
  const t = useTranslations("auth");
  const errorMessage = useAuthErrorMessage();
  const router = useRouter();
  const phoneId = useId();
  const codeId = useId();
  const errorId = useId();

  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  // Filled from the send response. Without WhatsApp OTP the screen looks exactly as before.
  const [channel, setChannel] = useState<"whatsapp" | "sms">("sms");
  const [whatsappAvailable, setWhatsappAvailable] = useState(false);
  const [smsAvailable, setSmsAvailable] = useState(true);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  async function sendOtp(target: string, requested?: "whatsapp" | "sms") {
    setBusy(true);
    setError(null);
    const result = await postJson(
      "/api/auth/otp/send",
      requested ? { phone: target, channel: requested } : { phone: target },
    );
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result));
      return false;
    }
    setChannel(result.channel ?? "sms");
    setWhatsappAvailable(result.whatsappAvailable ?? false);
    setSmsAvailable(result.smsAvailable ?? true);
    setSecondsLeft(OTP_RESEND_SECONDS);
    return true;
  }

  async function onSubmitPhone(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeIndianPhone(phoneInput);
    if (!normalized) {
      setError(errorMessage({ ok: false, error: "invalid_phone" }));
      return;
    }
    if (await sendOtp(normalized)) {
      setPhone(normalized);
      setCode("");
      setStep("code");
    }
  }

  async function onSubmitCode(event: React.FormEvent) {
    event.preventDefault();
    if (!phone) return;
    if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) {
      setError(errorMessage({ ok: false, error: "invalid_code" }));
      return;
    }
    setBusy(true);
    setError(null);
    const result = await postJson("/api/auth/otp/verify", { phone, code });
    if (!result.ok) {
      setBusy(false);
      setError(errorMessage(result));
      return;
    }
    if (onVerified) {
      await onVerified();
      setBusy(false);
      return;
    }
    router.replace(next ?? "/go");
    router.refresh();
  }

  const errorBox = error ? (
    <p id={errorId} role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-danger">
      {error}
    </p>
  ) : null;

  if (step === "phone") {
    return (
      <form onSubmit={onSubmitPhone} className="space-y-4" noValidate>
        {!embedded && (
          <div>
            <h1 className="text-2xl font-bold">{t("phoneTitle")}</h1>
            <p className="mt-1 text-muted">{t("phoneSubtitle")}</p>
          </div>
        )}
        <label htmlFor={phoneId} className="block text-sm font-semibold">
          {t("phoneLabel")}
        </label>
        <div className="flex items-stretch gap-2">
          <span className="flex min-h-14 items-center rounded-2xl bg-brand-50 px-4 text-lg font-semibold text-brand-800">
            +91
          </span>
          <input
            id={phoneId}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder={t("phonePlaceholder")}
            maxLength={14}
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className={`${inputClasses} min-h-14 tracking-wide`}
            required
          />
        </div>
        {errorBox}
        <button type="submit" disabled={busy} className={buttonClasses({ full: true })}>
          {t("sendOtp")}
          <ArrowRight className="size-5" aria-hidden="true" />
        </button>
        <p className="text-center text-sm text-muted">{t("privacyNote")}</p>
      </form>
    );
  }

  return (
    <form onSubmit={onSubmitCode} className="space-y-4" noValidate>
      <div>
        <h2 className={embedded ? "text-lg font-bold" : "text-2xl font-bold"}>{t("otpTitle")}</h2>
        <p className="mt-1 text-muted">
          {t(channel === "whatsapp" ? "otpSentWhatsApp" : "otpSentTo", {
            phone: phone ? maskPhone(phone) : "",
          })}
        </p>
        {channel === "whatsapp" && <p className="mt-1 text-sm text-muted">{t("otpWhatsAppHint")}</p>}
      </div>
      <label htmlFor={codeId} className="block text-sm font-semibold">
        {t("otpLabel")}
      </label>
      <input
        id={codeId}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d*"
        maxLength={OTP_LENGTH}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH))}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`${inputClasses} min-h-14 text-center text-2xl font-bold tracking-[0.5em]`}
        autoFocus
        required
      />
      {errorBox}
      <button type="submit" disabled={busy} className={buttonClasses({ full: true })}>
        {t("verify")}
        <ArrowRight className="size-5" aria-hidden="true" />
      </button>
      <div className="flex items-center justify-between gap-2 text-sm">
        <button
          type="button"
          className={buttonClasses({ variant: "ghost", size: "md", className: "px-3" })}
          onClick={() => {
            setStep("phone");
            setError(null);
          }}
        >
          {t("changeNumber")}
        </button>
        {secondsLeft > 0 ? (
          <span className="px-3 text-muted" aria-live="polite">
            {t("resendIn", { seconds: secondsLeft })}
          </span>
        ) : whatsappAvailable ? (
          <div className="flex flex-wrap justify-end gap-1">
            <button
              type="button"
              disabled={busy}
              className={buttonClasses({ variant: "ghost", size: "md", className: "px-3" })}
              onClick={() => phone && sendOtp(phone, "whatsapp")}
            >
              {t("resendWhatsApp")}
            </button>
            {smsAvailable && (
              <button
                type="button"
                disabled={busy}
                className={buttonClasses({ variant: "ghost", size: "md", className: "px-3" })}
                onClick={() => phone && sendOtp(phone, "sms")}
              >
                {t("sendBySms")}
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            className={buttonClasses({ variant: "ghost", size: "md", className: "px-3" })}
            onClick={() => phone && sendOtp(phone)}
          >
            {t("resend")}
          </button>
        )}
      </div>
    </form>
  );
}
