# Sarita Tuition Bureau

A managed home-tuition service for parents in Varanasi. Parents request a tutor, and the team assigns one verified teacher. The parent gets a free demo, pays monthly in advance, and tracks every class.

Full specification: [PROJECT_SPEC.md](PROJECT_SPEC.md). Decisions made along the way: [ASSUMPTIONS.md](ASSUMPTIONS.md). Login design: [docs/auth.md](docs/auth.md).

**Stack:** Next.js 16 (App Router) + TypeScript + Tailwind 4, Supabase (Postgres, RLS, Auth; Mumbai region), MSG91, Razorpay (M5), WhatsApp Cloud API (M7), Vercel. Mobile-first PWA, Hindi default with English toggle.

## Status

| Milestone | State |
|---|---|
| M0 Scaffold: i18n, PWA, CI | ✅ |
| M1 Schema, roles, auth, RLS | ✅ |
| M2–M10 | Not started |

## Project layout

```
messages/            hi.json (default), en.json: all user-facing text
supabase/migrations  database schema, RLS policies, default settings
src/app/[locale]/    pages (Hindi at /, English at /en)
src/app/api/         auth routes, Supabase SMS hook, health check
src/lib/             auth, rate limits, SMS provider, phone, money helpers
src/proxy.ts         locale routing, session refresh, login redirects
tests/unit           Vitest unit tests
tests/db             RLS and rate-limit tests (in-process Postgres, no Docker)
```

## Run locally

Requires Node 22.

```bash
npm install
cp .env.example .env.local   # fill in what you have; the public site runs with nothing set
npm run dev                  # http://localhost:3000
```

Before pushing, run all checks:

```bash
npm run check   # typecheck + lint + all tests
npm run build
```

Without Supabase keys you can browse the landing page and switch languages. Login pages say "login is being set up".

### Optional: local Supabase (needs Docker)

```bash
npx supabase start          # applies supabase/migrations
npx supabase status         # copy API URL + anon + service_role keys into .env.local
```

Local test numbers `9999900001`, `9999900002` and `9999900003` all accept OTP `123456`.

## Go-live setup (no terminal needed)

1. **Supabase.** Create a project in the **Mumbai (ap-south-1)** region.
2. **Apply the database.** Choose one:
   - **(a)** In GitHub, add repository secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD`. Then go to Actions > **Apply database migrations** > Run workflow.
   - **(b)** In Supabase > SQL Editor, run each file in `supabase/migrations/` in order.
3. **Vercel.** Import the GitHub repo and add the environment variables from `.env.example`. At minimum set:
   - `NEXT_PUBLIC_APP_URL`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `RATE_LIMIT_HASH_SECRET`
   - `SUPABASE_SMS_HOOK_SECRET`
   - `SMS_PROVIDER`
   - the `MSG91_*` variables
4. **Supabase Auth settings:**
   - **Providers > Phone:** enable. Set SMS OTP length to **6** and expiry to **300** seconds.
   - **Hooks > Send SMS hook:** type HTTPS, URL `https://<your-domain>/api/auth/sms-hook`. Generate a secret and copy it into Vercel as `SUPABASE_SMS_HOOK_SECRET`.
   - **URL configuration:** set the Site URL to your domain.
   - If available, disable email sign-ups (staff accounts are created by you).
5. **Create the first admin:**
   - In Supabase go to Authentication > Users > Add user. Enter an email and a strong password, and tick auto-confirm.
   - Then run this in the SQL Editor:
     ```sql
     update public.profiles set role = 'admin', full_name = 'Your Name' where email = 'you@example.com';
     ```
   - Repeat for your father's account.
   - Alternative: `ADMIN_INITIAL_PASSWORD='...' npm run admin:create -- --email you@example.com --name "Name" --role admin`.
6. **Check the deployment.** `https://<your-domain>/api/health` should return `{"ok":true,"supabase":"ok"}`.

### Switching SMS from stub to real

Set `SMS_PROVIDER=msg91` and set `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` (the DLT-approved OTP template). Set `MSG91_OTP_VAR_NAME` to that template's variable name, for example `otp` for `##otp##`. Then redeploy. The stub refuses to run in production.

### Razorpay and WhatsApp test/live switch

These arrive in M5 and M7. `RAZORPAY_MODE=test|live` controls payments. WhatsApp falls back to ready-to-send `wa.me` links until the Meta API is approved.

## Business settings

Everything in spec Section 3 lives in the `app_settings` table and can be changed without a code change: commission %, guarantee days, late threshold, OTP limits, classes, boards, subjects, budget bands, and so on. An admin settings screen arrives in a later milestone. Until then, edit the values in Supabase > Table Editor > `app_settings`.

## Design

Two colours, both defined only in `src/app/globals.css`:

- **Ganga indigo** (`brand-600 #5a45ee`) for trust
- **Marigold** (`marigold-500 #ff8a1f`) for warmth

Fonts are Plus Jakarta Sans and Noto Sans Devanagari, self-hosted. Tap targets are at least 48 px tall and layouts are tested at 360 px width. Icons are generated from `src/app/icon.svg` with `node scripts/generate-icons.mjs`.
