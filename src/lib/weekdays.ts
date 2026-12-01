/** ISO weekday (1 = Monday … 7 = Sunday) labels for a locale. */
export function weekdayChoices(locale: string, style: "short" | "long" = "short"): { code: string; label: string }[] {
  const fmt = new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "hi-IN", { weekday: style, timeZone: "UTC" });
  // 2024-01-01 was a Monday.
  return [1, 2, 3, 4, 5, 6, 7].map((day) => ({ code: String(day), label: fmt.format(new Date(Date.UTC(2024, 0, day))) }));
}
