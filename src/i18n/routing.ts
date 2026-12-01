import { defineRouting } from "next-intl/routing";

export const locales = ["hi", "en"] as const;
export type Locale = (typeof locales)[number];

/** Narrows a route param to a supported locale (the [locale] layout already 404s unknown ones). */
export function toLocale(value: string): Locale {
  return (locales as readonly string[]).includes(value) ? (value as Locale) : "hi";
}

export const routing = defineRouting({
  locales,
  // Hindi is the default and lives at "/"; English lives under "/en".
  defaultLocale: "hi",
  localePrefix: "as-needed",
});
