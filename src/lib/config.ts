// Non-secret product constants. Business rules that the team may change live in the
// `app_settings` table (see supabase/migrations); these are only fallbacks used before
// the database is reachable, so they must match the seeded defaults.
export const DEFAULT_GUARANTEE_DAYS = 14;

export const OTP_LENGTH = 6;
export const OTP_RESEND_SECONDS = 60;

/** Digits-only WhatsApp support number (e.g. 919876543210), or null if not configured. */
export function getSupportWhatsApp(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP?.replace(/\D/g, "") ?? "";
  return /^[1-9]\d{9,14}$/.test(raw) ? raw : null;
}
