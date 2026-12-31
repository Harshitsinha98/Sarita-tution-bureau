"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

const KNOWN = [
  "invalid_phone",
  "invalid_code",
  "rate_limited",
  "too_many_attempts",
  "account_blocked",
  "not_configured",
  "invalid_credentials",
  "generic",
] as const;
type Known = (typeof KNOWN)[number];

/** Success responses may carry extra fields, e.g. the OTP channel from /api/auth/otp/send. */
export type ApiResult =
  | { ok: true; channel?: "whatsapp" | "sms"; whatsappAvailable?: boolean; smsAvailable?: boolean }
  | { ok: false; error: string; retryAfter?: number };

/** POSTs JSON to one of our auth routes. Network failures map to "generic". */
export async function postJson(url: string, body: unknown): Promise<ApiResult> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
    const data = (await response.json().catch(() => null)) as ApiResult | null;
    if (response.ok && data?.ok) return data;
    return { ok: false, error: data && !data.ok ? data.error : "generic", retryAfter: data && !data.ok ? data.retryAfter : undefined };
  } catch {
    return { ok: false, error: "generic" };
  }
}

/** Turns an API error code into a translated message. */
export function useAuthErrorMessage() {
  const t = useTranslations("auth.errors");
  return useCallback(
    (result: Extract<ApiResult, { ok: false }>) => {
      const code: Known = (KNOWN as readonly string[]).includes(result.error) ? (result.error as Known) : "generic";
      const minutes = Math.max(1, Math.ceil((result.retryAfter ?? 60) / 60));
      if (code === "rate_limited" || code === "too_many_attempts") return t(code, { minutes });
      return t(code);
    },
    [t],
  );
}
