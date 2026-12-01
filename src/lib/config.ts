// Non-secret product constants. Business rules that the team may change live in the
// `app_settings` table (see supabase/migrations); these are only fallbacks used before
// the database is reachable, so they must match the seeded defaults.
export const DEFAULT_GUARANTEE_DAYS = 14;
export const DEFAULT_RESCHEDULE_NOTICE_HOURS = 6;

/** Lowest monthly fee shown on the landing page ("fees from"), in paise. */
export const FEES_FROM_PAISE = 200000;

export const OTP_LENGTH = 6;
export const OTP_RESEND_SECONDS = 60;

/** Founder-provided public support number. Can be overridden by NEXT_PUBLIC_SUPPORT_WHATSAPP. */
const DEFAULT_SUPPORT_WHATSAPP = "919653043939";

/** Digits-only WhatsApp support number (e.g. 919876543210). */
export function getSupportWhatsApp(): string {
  const raw = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP?.replace(/\D/g, "") ?? "";
  return /^[1-9]\d{9,14}$/.test(raw) ? raw : DEFAULT_SUPPORT_WHATSAPP;
}

export function whatsappLink(phoneDigits: string, text?: string): string {
  return `https://wa.me/${phoneDigits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Only allow same-site relative redirects like "/request" (never "//evil.com"). */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  return value.length > 200 ? null : value;
}
