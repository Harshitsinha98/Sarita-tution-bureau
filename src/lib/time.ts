/**
 * India Standard Time helpers. IST is UTC+05:30 all year (no daylight saving), so plain
 * offset arithmetic is exact. Timestamps are stored in UTC.
 */
export const IST_OFFSET_MS = 5.5 * 3600 * 1000;

/** "YYYY-MM-DD" for the IST calendar day of `at`. */
export function istDate(at: Date = new Date()): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant for an IST wall-clock date + "HH:MM". */
export function istToUtc(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+05:30`);
}

/** ISO weekday (1 = Monday … 7 = Sunday) of an IST calendar date "YYYY-MM-DD". */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Start (inclusive) and end (exclusive) of an IST day, as UTC Dates. */
export function istDayBounds(date: string): { start: Date; end: Date } {
  const start = istToUtc(date, "00:00");
  return { start, end: new Date(start.getTime() + 24 * 3600 * 1000) };
}

/** ISO timestamps `days` days before and after now (for list windows). */
export function windowAroundNow(daysBack: number, daysAhead: number): { from: string; to: string } {
  const now = Date.now();
  return { from: new Date(now - daysBack * 86400000).toISOString(), to: new Date(now + daysAhead * 86400000).toISOString() };
}

/** ISO timestamp `minutes` minutes ago. */
export function minutesAgoIso(minutes: number): string {
  return new Date(Date.now() - minutes * 60000).toISOString();
}
