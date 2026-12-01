/**
 * Indian mobile number helpers. Only +91 mobiles (starting 6-9, 10 digits) are accepted,
 * which matches MSG91 DLT routing and the Varanasi-only launch.
 */

const INDIAN_MOBILE = /^[6-9]\d{9}$/;

/** Returns the number in E.164 form ("+919876543210") or null if it is not a valid Indian mobile. */
export function normalizeIndianPhone(input: string): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.length > 20) return null;
  if (!/^[+\d\s()-]+$/.test(trimmed)) return null;

  let digits = trimmed.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);

  return INDIAN_MOBILE.test(digits) ? `+91${digits}` : null;
}

/** "+919876543210" -> "919876543210" (format used by MSG91 and wa.me links). */
export function toProviderDigits(e164: string): string {
  return e164.replace(/^\+/, "");
}

/** "+919876543210" -> "+91 98•••••210" for showing a number without exposing it fully. */
export function maskPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  const local = digits.length > 10 ? digits.slice(-10) : digits;
  if (local.length !== 10) return "••••••••••";
  return `+91 ${local.slice(0, 2)}•••••${local.slice(7)}`;
}
