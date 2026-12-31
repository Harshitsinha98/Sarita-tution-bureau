# Sarita Tuition Bureau

Managed home and online tuition for parents in Varanasi. A parent requests a tutor (at home, online or either), and the team matches one verified teacher. The parent gets a free demo, pays monthly in the parent portal, and tracks every class. If a teacher cannot come, a backup teacher can take that class online. Teachers are paid monthly for parent-confirmed classes, minus commission (15% by default, shown to parents).

- Spec: [PROJECT_SPEC.md](PROJECT_SPEC.md)
- Decisions: [ASSUMPTIONS.md](ASSUMPTIONS.md)
- Login design: [docs/auth.md](docs/auth.md)
- Android app: [docs/android-app.md](docs/android-app.md)
- Cloudflare hosting: [docs/cloudflare.md](docs/cloudflare.md)
- Build report: [docs/BUILD_REPORT.md](docs/BUILD_REPORT.md)

**Stack:** Next.js 16 + TypeScript + Tailwind 4, Supabase (Mumbai), Razorpay, MSG91, WhatsApp Cloud API, Vercel (or Cloudflare Workers, see docs/cloudflare.md). Mobile-first PWA, Hindi by default with an English toggle.

## Who uses what

| Who | Where | Login |
|---|---|---|
| Parent | `/parent`: child dashboard, classes (join online classes), fees and pay, reports, settings | Mobile OTP |
| Teacher | `/teach` → apply (home, online or both). `/teacher`: today (start online classes, backup classes), offers, students, earnings | Mobile OTP |
| Admin / ops | `/admin`: alerts, requests, today (backup teacher, move class online), students, Sarita tests, teachers, fees, payouts, messages, reports, KPIs, settings, audit | Email + password |

Students have no login (spec Section 2). The earlier student PIN login was removed in v1.1.

## Run locally

```bash
npm install
cp .env.example .env.local     # fill in what you have
npm run dev                    # http://localhost:3000
npm run check                  # typecheck + lint + all tests (no Docker needed)
npm run build
```

## Go-live checklist

1. **Database.** The migrations up to `20261201000900` are already applied to the Mumbai project. **Apply `20261212000100_online_hybrid_and_guarantees.sql` (v1.1)** with GitHub Actions > *Apply database migrations*, or paste it into the Supabase SQL Editor. It drops the old `student_pins` table.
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
   - **Pilot before DLT:** `SMS_PROVIDER=gateway` sends OTPs from an Android phone through textbee. Setup, limits and risks are in `docs/auth.md` ("Pilot option"). Switch to MSG91 once DLT is paid.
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
   - enroll the student: choose home, online or hybrid and paste the meeting link (made from the company Google account) for online. This creates the fee and the payment link.
3. **Today:** a red card means the teacher has not arrived or joined. Call the teacher; if they cannot come, open "No missed class" and give the class to a backup teacher, or move a home class online for the day.
4. **Sarita tests:** take the baseline test around the demo and a test every month (at home or online), and enter it under **Admin > Sarita tests**. After 3 months the page shows whether the result guarantee is met; an admin can apply the commission credit.
5. **Messages:** send pending WhatsApp messages with one tap each.
6. **Payouts:** at month end, tap *Calculate now* and download the CSV. Pay by bank/UPI, then enter each UTR.

## Business settings

Everything in spec Section 3 is in **Admin > Settings**: commission, guarantee days, late threshold, OTP limits, classes (with the allowed modes per class), boards, subjects, budget bands, areas and topics. v1.1 adds `online_fee_discount_pct`, `replacement_free_anytime`, `result_guarantee_months`, `result_guarantee_min_improvement_pts`, `join_window_before_min` and `backup_teacher_enabled` (see spec Section 18).

## Project layout

```
messages/<lang>/*.json   all text (hi default, en)          supabase/migrations   schema, RLS, functions
src/app/[locale]/        pages per area                      src/app/api/          auth, webhooks, cron, uploads
src/lib/                 matching, payouts, metrics, jobs, notifications, razorpay, auth
tests/unit, tests/db     Vitest unit + RLS/database tests (PGlite)
```
