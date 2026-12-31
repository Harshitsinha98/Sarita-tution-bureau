/**
 * Cloudflare Worker entry (wrangler.jsonc "main").
 * - fetch: the Next.js app, built by `opennextjs-cloudflare build` into .open-next/.
 * - scheduled: cron triggers call the existing /api/cron/<job> route through the same app, with
 *   the same `Authorization: Bearer $CRON_SECRET` check Vercel Cron used.
 * See https://opennext.js.org/cloudflare/howtos/custom-worker
 */
import handler from "../.open-next/worker.js";
import { jobForCron } from "./cron-jobs.mjs";

const worker = {
  fetch: handler.fetch,

  async scheduled(event, env, ctx) {
    const job = jobForCron(event.cron);
    if (!job) {
      console.error(JSON.stringify({ level: "error", event: "cron_unknown", cron: event.cron }));
      return;
    }
    if (!env.CRON_SECRET) {
      console.error(JSON.stringify({ level: "error", event: "cron_secret_missing", job }));
      return;
    }
    const request = new Request(`https://cron.internal/api/cron/${job}`, {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    const response = await handler.fetch(request, env, ctx);
    // Throwing marks this cron run as failed in the Cloudflare dashboard (Workers > Cron events).
    if (!response.ok) throw new Error(`cron ${job} failed with HTTP ${response.status}`);
  },
};

export default worker;
