# Hosting on Cloudflare Workers

Live on Cloudflare: **https://sarita-tuition-bureau.saritatuition.workers.dev** (worker `sarita-tuition-bureau`, account subdomain `saritatuition`).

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

1. **Cloudflare account.** The `saritatuition.workers.dev` subdomain is already created (for a new account: open Workers & Pages once, or set it with the API). Choose the **Workers Paid** plan: the free plan allows only 10 ms CPU per request, which is too little for server-rendered pages.
2. **API token.** Create one from the "Edit Cloudflare Workers" template, limited to this account. Store it only as the GitHub secret `CLOUDFLARE_API_TOKEN`, plus the variable `CLOUDFLARE_ACCOUNT_ID`.
3. **Settings live in Cloudflare, not in the build.** No browser code reads `NEXT_PUBLIC_*`, so the server reads every value at runtime from the Worker. `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_SUPPORT_WHATSAPP` are in `wrangler.jsonc` (`vars`). Do **not** set `NEXT_PUBLIC_*` in the build environment: Next.js would compile that value in and ignore the Worker's value.
4. **Worker variables and secrets.** Workers & Pages > sarita-tuition-bureau > Settings > Variables and Secrets. `keep_vars` in `wrangler.jsonc` keeps them across deploys.
   - Already set: `CRON_SECRET`, `RATE_LIMIT_HASH_SECRET`, `APP_SIGNING_SECRET` (new random values, only used by this Worker).
   - Add as **Text**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `RAZORPAY_MODE`, `SMS_PROVIDER`.
   - Add as **Secret**, same values as Vercel: `SUPABASE_SERVICE_ROLE_KEY`, `BANK_DETAILS_ENCRYPTION_KEY` (must match, or saved teacher bank details cannot be decrypted), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_SMS_HOOK_SECRET`, and the SMS and WhatsApp variables you use.
   - Optional, for Sarita AI in the admin panel: `OPENAI_API_KEY` (**Secret**), and if you want them `OPENAI_MODEL` (default `gpt-4o-mini`) and `AI_HOURLY_LIMIT` (default 60 questions per staff member per hour) as **Text**.
5. **Deploy.** `npm run cf:deploy` with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set, or Actions > _Deploy to Cloudflare_ > Run workflow. Then check `https://<worker>.workers.dev/api/health`, which should return `{"ok":true,"supabase":"ok"}`.
6. **Test on the workers.dev URL** with Supabase test numbers and Razorpay test mode: request form, OTP login, teacher apply with document upload, payment, class marking, report card image.

## Switching production (cutover)

Do this only after step 6 passes. Without a custom domain, `<domain>` below is `sarita-tuition-bureau.saritatuition.workers.dev`. A custom domain later (for example `saritatuition.in`) means repeating step 3 once.

1. Custom domain only: add it to Cloudflare and attach it to the Worker (Workers > Settings > Domains & Routes > Custom domain).
2. Custom domain only: set `NEXT_PUBLIC_APP_URL` in `wrangler.jsonc` to the new URL and redeploy.
3. Update every place that stores the old URL:
   - Supabase: Auth > URL configuration (Site URL), and the Send SMS hook URL `https://<domain>/api/auth/sms-hook`.
   - Razorpay: webhook URL `https://<domain>/api/webhooks/razorpay`.
   - Meta WhatsApp: webhook URL `https://<domain>/api/webhooks/whatsapp`.
   - Android TWA: `android/twa-manifest.json` host and `assetlinks.json` (see `docs/android-app.md`).
4. Keep Vercel running for a week as a fallback. To roll back, point the webhooks and the domain back to Vercel.
5. **Turn off the Vercel crons the same day** (remove `crons` from `vercel.json` or pause the project). Once Supabase keys are on the Worker, its crons process real data too, and jobs would run on both hosts. They are idempotent, but there is no reason to run them twice. After the week, delete the Vercel project.

## Cost

Workers Paid: $5/month (≈ ₹468) includes 10 million requests and 30 million CPU-milliseconds per month ([Cloudflare](https://developers.cloudflare.com/changelog/product/billing/)). A 10–50 student pilot will use a small fraction of that. Waiting for Supabase or Razorpay does not count as CPU time.
