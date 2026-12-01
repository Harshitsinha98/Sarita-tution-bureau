import type { PublicCatalog } from "@/lib/settings";

/** Helpers that turn stored codes into labels for the current language. */

export function optionLabel(list: { code: string; hi: string; en: string }[], code: string | null | undefined, locale: string) {
  if (!code) return "—";
  const found = list.find((o) => o.code === code);
  return found ? (locale === "en" ? found.en : found.hi) : code;
}

export function subjectsLabel(catalog: PublicCatalog, codes: string[] | null | undefined, locale: string): string {
  if (!codes?.length) return "—";
  return codes.map((c) => optionLabel(catalog.subjects, c, locale)).join(", ");
}

export function classLabel(catalog: PublicCatalog, code: string | null | undefined, locale: string): string {
  return optionLabel(catalog.classes, code, locale);
}

export function boardLabel(catalog: PublicCatalog, code: string | null | undefined, locale: string): string {
  return optionLabel(catalog.boards, code, locale);
}

const IST = "Asia/Kolkata";

export function formatDateTime(value: string | Date | null | undefined, locale: string): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "hi-IN", {
    timeZone: IST,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    numberingSystem: "latn",
  }).format(new Date(value));
}

export function formatDate(value: string | Date | null | undefined, locale: string): string {
  if (!value) return "—";
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00+05:30`) : new Date(value);
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "hi-IN", {
    timeZone: IST,
    day: "numeric",
    month: "short",
    year: "numeric",
    numberingSystem: "latn",
  }).format(date);
}

export function formatTime(value: string | Date | null | undefined, locale: string): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "hi-IN", {
    timeZone: IST,
    hour: "numeric",
    minute: "2-digit",
    numberingSystem: "latn",
  }).format(new Date(value));
}

export function formatWeekday(value: string | Date, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "hi-IN", { timeZone: IST, weekday: "short" }).format(new Date(value));
}

export function percent(part: number, whole: number): number | null {
  if (!whole) return null;
  return Math.round((part / whole) * 100);
}
