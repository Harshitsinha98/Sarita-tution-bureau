"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { buttonClasses } from "@/components/ui/button-styles";
import { Alert, Field, inputClass } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";

export function StudentLoginForm() {
  const t = useTranslations("student");
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/student/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ phone, pin }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; retryAfter?: number } | null;
      if (response.ok && data?.ok) {
        router.replace("/student");
        router.refresh();
        return;
      }
      setError(data?.error === "rate_limited" ? t("limited", { minutes: Math.max(1, Math.ceil((data.retryAfter ?? 60) / 60)) }) : t("error"));
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t("loginTitle")}</h1>
        <p className="mt-1 text-muted">{t("loginHint")}</p>
      </div>
      <Field label={t("phone")} htmlFor="s-phone">
        <input id="s-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputClass} min-h-14 text-lg`} required />
      </Field>
      <Field label={t("pin")} htmlFor="s-pin">
        <input
          id="s-pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
          className={`${inputClass} min-h-14 text-center text-2xl tracking-[0.6em]`}
          required
        />
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      <button type="submit" disabled={busy || pin.length !== 4} className={buttonClasses({ full: true })}>
        {t("login")}
      </button>
      <p className="text-sm text-muted">{t("noPin")}</p>
    </form>
  );
}
