# Sarita Tuition Bureau

Managed home tuition for parents in Varanasi. A parent requests a tutor, and the team matches one verified teacher. The parent gets a free demo, pays monthly in the parent portal, and tracks every class. Teachers are paid monthly for parent-confirmed classes, minus commission.

- Spec: [PROJECT_SPEC.md](PROJECT_SPEC.md)
- Decisions: [ASSUMPTIONS.md](ASSUMPTIONS.md)
- Login design: [docs/auth.md](docs/auth.md)
- Android app: [docs/android-app.md](docs/android-app.md)
- Build report: [docs/BUILD_REPORT.md](docs/BUILD_REPORT.md)

**Stack:** Next.js 16 + TypeScript + Tailwind 4, Supabase (Mumbai), Razorpay, MSG91, WhatsApp Cloud API, Vercel. Mobile-first PWA, Hindi by default with an English toggle.

## Who uses what

| Who | Where | Login |
|---|---|---|
| Parent | `/parent`: child dashboard, classes, fees and pay, reports, settings | Mobile OTP |
| Teacher | `/teach` → apply. `/teacher`: today, offers, students, earnings | Mobile OTP |
| Student | `/student`: homework, marks, next class | Parent's mobile + 4-digit PIN |
| Admin / ops | `/admin`: alerts, requests, today, students, teachers, fees, payouts, messages, reports, KPIs, settings, audit | Email + password |

## Run locally

```bash
npm install
cp .env.example .env.local     # fill in what you have
npm run dev                    # http://localhost:3000
npm run check                  # typecheck + lint + all tests (no Docker needed)
npm run build
```

## Go-live checklist

1. **Database.** The migrations in `supabase/migrations/` are already applied to the Mumbai project. To apply new ones, use GitHub Actions > *Apply database migrations*, or run them in the Supabase SQL Editor in order.
2. **Vercel environment variables.** Copy every **REQUIRED** item from `.env.example`, then redeploy.
3. **Supabase Auth.**
   - **Phone provider:** turn it on, with OTP length 6 and expiry 300 s.
   - **Send SMS hook:** HTTPS to `https://<domain>/api/auth/sms-hook`. Put its secret in `SUPABASE_SMS_HOOK_SECRET`.
   - **Site URL:** set it to your domain.
   - **Test phone numbers:** add them until MSG91 is live.
4. **Admin accounts.**
   - In Supabase, go to Authentication > Users > Add user (tick auto-confirm).
   - Then run in the SQL Editor: `update public.profiles set role='admin', full_name='Name' where email='you@example.com';`
   - Later you can add staff from **Admin > Settings > Staff**.
5. **Razorpay.**
   - Add the keys and set `RAZORPAY_MODE=test`.
   - Under Dashboard > Webhooks, add `https://<domain>/api/webhooks/razorpay` with these events: `payment_link.paid`, `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed`.
   - Copy the webhook secret into `RAZORPAY_WEBHOOK_SECRET`.
   - To go live, switch to the `rzp_live_` keys **and** set `RAZORPAY_MODE=live`.
6. **SMS.** Set `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` (DLT-approved), and `MSG91_OTP_VAR_NAME`.
7. **WhatsApp (optional).** Until this is set up, every message appears in **Admin > Messages** with a one-tap "Open WhatsApp" button.
   - Create the templates listed on that screen in Meta.
   - Set `WHATSAPP_*`.
   - Use the webhook `https://<domain>/api/webhooks/whatsapp`, with the verify token from `WHATSAPP_VERIFY_TOKEN`.
8. **Jobs.**
   - `vercel.json` runs `/api/cron/daily` at 9:00 IST and `/api/cron/evening` at 18:00 IST. Set `CRON_SECRET`.
   - For the 10-minute no-show alert, run this once in the Supabase SQL Editor (enable `pg_cron` and `pg_net` first):
     ```sql
     select cron.schedule('no-show-check', '*/10 * * * *', $$
       select net.http_get(url := 'https://<domain>/api/cron/no_show_check',
         headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'))
     $$);
     ```
   - Any job can be run by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/<job>`. Job names are `generate_sessions`, `no_show_check`, `auto_confirm`, `weekly_summary`, `fee_reminders`, `monthly_reports`, `payout_calc`, `alert_rules`, `reconcile_payments` and `whatsapp_retry`.
9. **Health check.** `https://<domain>/api/health` should show `{"ok":true,"supabase":"ok"}`.
10. **Android app.** Follow `docs/android-app.md`.

## Daily operations (admin)

1. **Alerts:** handle anything red first (disputes, no-shows, low ratings, replacement requests).
2. **Requests:** open a new request, call or WhatsApp the parent, then:
   - send an offer to a suggested teacher;
   - schedule the demo;
   - record the outcome and baseline scores;
   - enroll the student. This creates the fee and the payment link.
3. **Messages:** send pending WhatsApp messages with one tap each.
4. **Payouts:** at month end, tap *Calculate now* and download the CSV. Pay by bank/UPI, then enter each UTR.

## Business settings

Everything in spec Section 3 is in **Admin > Settings**: commission, guarantee days, late threshold, OTP limits, classes, boards, subjects, budget bands, areas and topics.

## Project layout

```
messages/<lang>/*.json   all text (hi default, en)          supabase/migrations   schema, RLS, functions
src/app/[locale]/        pages per area                      src/app/api/          auth, webhooks, cron, uploads
src/lib/                 matching, payouts, metrics, jobs, notifications, razorpay, auth
tests/unit, tests/db     Vitest unit + RLS/database tests (PGlite)
```
