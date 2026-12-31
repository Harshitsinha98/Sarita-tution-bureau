/**
 * Cloudflare cron triggers → /api/cron/<job>. Times are UTC (IST = UTC + 5:30).
 * Every key here must also be listed in `triggers.crons` in wrangler.jsonc
 * (tests/unit/cloudflare-crons.test.ts checks this).
 */
export const CRON_JOBS = {
  "30 3 * * *": "daily", // 09:00 IST: morning batch (same as the old Vercel cron)
  "30 12 * * *": "evening", // 18:00 IST: no-show sweep + Sunday summary (same as the old Vercel cron)
  "*/10 * * * *": "no_show_check", // every 10 minutes (on Vercel's free plan this needed Supabase pg_cron)
};

/** @param {string} cron */
export function jobForCron(cron) {
  return Object.hasOwn(CRON_JOBS, cron) ? CRON_JOBS[cron] : null;
}
