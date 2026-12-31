# Hosting on Cloudflare Workers

The app can run on Cloudflare Workers through the OpenNext adapter (`@opennextjs/cloudflare`), as well as on Vercel. Nothing else changes: Supabase (Mumbai), Razorpay, WhatsApp and SMS stay the same.

**Why move from Vercel.** Vercel's free Hobby plan is for non-commercial use only, and its crons run once a day. Workers Paid costs $5/month (about ₹468 at ₹93.65/$), and cron triggers can run every few minutes, so the 10-minute no-show check runs without Supabase `pg_cron`.

**Known risk.** The adapter marks Next.js 16 `proxy.ts` (locale routing and login redirects) on Cloudflare as _experimental, not officially maintained_. It builds and works in local tests. Re-test after every `next` or `@opennextjs/cloudflare` upgrade, and keep the Vercel deployment until Cloudflare has run well for a week.

## What is Cloudflare-specific

| File                                      | Purpose                                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `wrangler.jsonc`                          | Worker name, Node.js compatibility, static assets (`ASSETS`), cron triggers                            |
| `open-next.config.ts`                     | OpenNext settings (no ISR cache: user pages are dynamic)                                               |
| `cloudflare/worker.mjs`                   | Worker entry: the Next.js app plus a `scheduled` handler for crons                                     |
| `cloudflare/cron-jobs.mjs`                | Cron → `/api/cron/<job>` map (UTC). A unit test keeps it in sync with `wrangler.jsonc`                 |
| `src/lib/report-fonts.ts`                 | Report-card fonts: disk on Node, `ASSETS` binding on Workers (`public/fonts/`)                         |
| `src/lib/http.ts` `clientIp`              | On Workers only `cf-connecting-ip` is trusted, so a fake `x-real-ip` cannot get around OTP rate limits |
| `.github/workflows/deploy-cloudflare.yml` | Manual deploy from GitHub Actions                                                                      |

## Crons (IST = UTC + 5:30)

| Cron (UTC)     | IST          | Job                                 |
| -------------- | ------------ | ----------------------------------- |
| `30 3 * * *`   | 09:00 daily  | `daily` (same as the Vercel cron)   |
| `30 12 * * *`  | 18:00 daily  | `evening` (same as the Vercel cron) |
| `*/10 * * * *` | every 10 min | `no_show_check`                     |

The scheduled handler calls the existing route with `Authorization: Bearer $CRON_SECRET`, so `CRON_SECRET` must be set as a Worker secret. A failed run shows under Workers > sarita-tuition-bureau > Cron events. If you also set up the Supabase `pg_cron` no-show job from the README, remove it: the check would run twice. It is idempotent, but it costs extra requests.

## Commands

```bash
npm run cf:build     # OpenNext build into .open-next/
npm run cf:preview   # build + run locally in the Workers runtime (http://localhost:8787)
npm run cf:deploy    # build + deploy (needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID)
```

For `cf:preview`, put local values in `.dev.vars` (git-ignored, same format as `.env`). Test a cron locally with `npx wrangler dev --test-scheduled`, then open `http://localhost:8787/__scheduled?cron=*/10+*+*+*+*`.

## First deploy

1. **Cloudflare account.** Open Workers & Pages once in the dashboard; this creates the `<name>.workers.dev` subdomain. Choose the **Workers Paid** plan: the free plan allows only 10 ms CPU per request, which is too little for server-rendered pages.
2. **API token.** Create one from the "Edit Cloudflare Workers" template, limited to this account. Store it only as the GitHub secret `CLOUDFLARE_API_TOKEN`.
3. **Build-time variables.** In GitHub, add the variables listed at the top of `deploy-cloudflare.yml`. `NEXT_PUBLIC_*` values are compiled into the browser bundle, so they must exist when the build runs. Changing one needs a new deploy.
4. **Worker secrets.** Add every other variable marked REQUIRED in `.env.example`, either with `npx wrangler secret put NAME` or under Workers > Settings > Variables and Secrets. Use the same values as Vercel. Do not add `SMS_GATEWAY_*` or optional features you have not set up.
5. **Deploy.** Actions > _Deploy to Cloudflare_ > Run workflow. Then check `https://<worker>.workers.dev/api/health`, which should return `{"ok":true,"supabase":"ok"}`.
6. **Test on the workers.dev URL** with Supabase test numbers and Razorpay test mode: request form, OTP login, teacher apply with document upload, payment, class marking, report card image.

## Switching production (cutover)

Do this only after step 6 passes. Best done with your own domain (for example `saritatuition.in`), so the URL never changes again.

1. Add the domain to Cloudflare and attach it to the Worker (Workers > Settings > Domains & Routes > Custom domain).
2. Set `NEXT_PUBLIC_APP_URL` to the new URL (GitHub variable) and redeploy.
3. Update every place that stores the old URL:
   - Supabase: Auth > URL configuration (Site URL), and the Send SMS hook URL `https://<domain>/api/auth/sms-hook`.
   - Razorpay: webhook URL `https://<domain>/api/webhooks/razorpay`.
   - Meta WhatsApp: webhook URL `https://<domain>/api/webhooks/whatsapp`.
   - Android TWA: `android/twa-manifest.json` host and `assetlinks.json` (see `docs/android-app.md`).
4. Keep Vercel running for a week as a fallback. To roll back, point the webhooks and the domain back to Vercel.
5. After the week, delete the Vercel crons or project so jobs do not run on both hosts.

## Cost

Workers Paid: $5/month (≈ ₹468) includes 10 million requests and 30 million CPU-milliseconds per month ([Cloudflare](https://developers.cloudflare.com/changelog/product/billing/)). A 10–50 student pilot will use a small fraction of that. Waiting for Supabase or Razorpay does not count as CPU time.
