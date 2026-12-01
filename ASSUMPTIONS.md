# Assumptions

Every decision taken without an explicit answer from the founder. Change any of them by telling the builder.

## Product and business (founder answers, 1 Dec 2026)

- **Brand name.** The brand is "Sarita Tuition Bureau" (Hindi: सरिता ट्यूशन ब्यूरो). The repo name keeps its original spelling.
- **Ops access.** The founder's father gets the **admin** role, which has full access. The `ops` role still exists for future helpers. Ops can do everything except issue refunds, change settings, or change user roles.
- **Commission.** The default commission is **15%**, not the spec's 20%, following the founder's "low charges, play on volume" direction. It is editable in `app_settings.commission_pct` and per assignment.
- **Classes, boards and subjects.** The launch scope is classes 1–10, boards CBSE, ICSE and UP Board, and these subjects: all subjects, maths, science, English, Hindi, SST, Sanskrit, computer.
  - They are stored in `app_settings` (`supported_classes`, `supported_boards`, `supported_subjects`) with Hindi and English labels.
  - Because they are editable data, their labels live in the database instead of the i18n files.
- **Budget bands.** The default bands are up to ₹2,000, ₹2,000–3,500, ₹3,500–5,000 and ₹5,000+ per month. They are editable.
- **Localities.** The database starts with a list of 21 Varanasi localities plus "Other". Pincodes are left blank on purpose so no wrong data goes in. All of this is editable.
- **App.** For now the product is a PWA: Android first, installable from the browser. A Play Store build would later wrap the same code (Capacitor or TWA), so nothing needs to be rebuilt.

## Technical

- **OTP login.** OTP uses Supabase phone auth with a Send SMS hook to MSG91, not a custom JWT. `SUPABASE_JWT_SECRET` is unused. See `docs/auth.md`.
- **MSG91 API.** OTP SMS goes through the **Flow API** (`/api/v5/flow`), and the template variable name is configurable (`MSG91_OTP_VAR_NAME`). *Verify this with one real send in MSG91 before going live.*
- **OTP expiry and length.** These (300 seconds, 6 digits) are set in the Supabase dashboard, not in code.
- **Email sign-ups.** A stray email sign-up becomes a `parent` with no phone. Such an account is blocked from the parent and teacher areas, and admin login rejects it. If the Supabase dashboard lets you, disable email sign-ups.
- **Language.** Hindi is always the default. The browser's language is ignored. Once someone taps the toggle, a cookie remembers their choice.
- **Next.js setup.** The app uses Next.js 16 with the `proxy.ts` convention (middleware was renamed). Cache Components are **off** to keep the code simple; per-user pages are forced dynamic.
- **RLS tests.** These run on PGlite, an in-process Postgres, with a small stand-in for Supabase `auth`, so CI needs no Docker. The same SQL migrations are applied to the real Supabase project.
- **Write policies.** Parents can currently create their own parent row, children and requests. Teacher and parent write policies for sessions, offers and feedback are added in the milestone that ships each feature.
- **Teacher access to students.** A teacher sees a student only while they have a current assignment and their own status is `approved`. Teachers can never read the `parents` table, which holds addresses.
- **Append-only tables.** `audit_log` is append-only for everyone, including the service role.
- **Payments.** Payment rows can only be written by server code (Razorpay webhooks).
- **Content-Security-Policy.** Basic security headers ship now. A nonce-based CSP comes in M10.
- **Staff 2FA.** Admin TOTP comes in M10, where it is listed as optional in the spec.
- **Seed script.** The dev `seed` script comes with M2, when there are screens to fill. M1 has `npm run admin:create`.
- **Placeholder text.** The guarantee days (14) on the landing page come from a code constant that matches the setting. From M2 the page reads the value from `app_settings`.

## [CONFIRM WITH CA/LAWYER]

These are configurable placeholders and are **not legally verified**:

- `tax_rate_pct` (0)
- `guarantee_days`
- `consent_version` / `teacher_agreement_version` (`v0-draft`)
- data retention for `data_deletion_requests`
- Terms, Privacy, Refund and Teacher Agreement text (arrives in M2/M3)
