"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { buttonClasses } from "@/components/ui/button-styles";
import { useRouter } from "@/i18n/navigation";
import { postJson, useAuthErrorMessage } from "./useAuthError";

const inputClasses =
  "min-h-12 w-full rounded-2xl bg-white px-4 text-base ring-1 ring-line outline-none focus:ring-2 focus:ring-brand-500";

export function AdminLoginForm() {
  const t = useTranslations("auth.admin");
  const errorMessage = useAuthErrorMessage();
  const router = useRouter();
  const emailId = useId();
  const passwordId = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const result = await postJson("/api/auth/admin-login", {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    if (!result.ok) {
      setBusy(false);
      setError(errorMessage(result));
      return;
    }
    router.replace("/admin");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("subtitle")}</p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={emailId} className="block text-sm font-semibold">
          {t("email")}
        </label>
        <input id={emailId} name="email" type="email" autoComplete="username" required className={inputClasses} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={passwordId} className="block text-sm font-semibold">
          {t("password")}
        </label>
        <input
          id={passwordId}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClasses}
        />
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={buttonClasses({ full: true, size: "md" })}>
        {t("submit")}
      </button>
    </form>
  );
}
