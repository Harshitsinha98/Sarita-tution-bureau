# Assumptions

Decisions taken without an explicit answer from the founder, so the build could continue overnight. Change any of them by telling the builder.

## Founder answers (1 Dec 2026)

- **Name and contact.** The brand is "Sarita Tuition Bureau". The support WhatsApp number is +91 96530 43939.
- **Roles.** The founder's father gets the **admin** role, which allows everything. The `ops` role exists for future helpers: no refunds, no settings, no role changes, no payout CSV.
- **Commission.** The default is **15%**. It is editable in Settings and per enrollment.
- **Landing price line.** The landing page says "fees from ₹2,000/month" (constant `FEES_FROM_PAISE` in `src/lib/config.ts`).
- **Student login.** Students log in with the parent's phone plus a 4-digit PIN that the parent sets. They see only homework, marks and class time.
- **App.** The app is a PWA now, with the Play Store app as a TWA of the same site (`docs/android-app.md`).

## Product decisions made by the builder

- **Scope.** Classes 1–10, boards CBSE, ICSE and UP Board, 8 subjects, and 21 Varanasi areas plus "Other". All are editable in Settings.
- **WhatsApp opt-in.** The opt-in box on the request form is **unchecked** by default, for explicit consent (Meta policy). Messages sent from the admin's own WhatsApp (the manual mode) are not affected.
- **Teacher offers.** An offer expires after 48 hours.
- **Address visibility.** A teacher sees the home address only after **accepting the offer**, because they need it for the demo. It stays visible while the assignment is active.
- **"Aaya / Nahi aaya".** The teacher taps "I've arrived" when they reach the house, which records the arrival time and late flag. After class they tap "Class held" or "Student not available".
  - "Student not available" counts as delivered (short notice).
  - A teacher absence is set by the admin when resolving a dispute or a no-show alert. It automatically creates a parent credit worth one class (`floor(fee ÷ classes)`).
- **Parent cancellations.** A cancellation made `reschedule_notice_hours` (6) or more before the class reschedules it. One made later counts as held.
- **Money rounding.**
  - Per-class value is `floor(cycle amount ÷ classes)`.
  - Commission is rounded per assignment.
  - All money is in paise.
- **Payout periods.** Teachers are paid monthly (`YYYY-MM`). A new teacher is paid weekly (`YYYY-Www`) for their first 4 weeks after approval. A class confirmed after its period was already paid goes into the current month.
- **Billing cycles.** One cycle is one calendar month from the start date. The next cycle and its payment link are created `fee_reminder_days_before` (3) days before the current cycle ends. Unpaid cycles become overdue after their due date.
- **Monthly reports.** Report cards are created automatically on the 1st and queued to parents (`monthly_report_auto_send`). Admins can edit the remarks and resend.
- **Report image text.** The report-card **image** uses Latin (Hinglish) labels, because the image library does not shape Devanagari conjuncts correctly. The report **page** shows full Hindi and can be saved as a PDF from the browser's print option.
- **Cron limits.** Vercel's free plan allows daily crons only. Two crons run: morning (9:00 IST) and evening (18:00 IST). The 10-minute no-show check can run from Supabase `pg_cron` (README); until then it runs every evening.
- **Manual payments.** Admins can record payments made outside Razorpay (cash or UPI), with a reference. This creates an audit entry.
- **Refunds.** Admin only, with a required reason. Razorpay payments are refunded through the API, and manual payments are only recorded.

## Technical

- **OTP.** Login uses Supabase phone auth with a Send SMS hook to MSG91 (`docs/auth.md`). Verify the MSG91 Flow template variable name with one real SMS.
- **Next.js setup.** Next.js 16 with `proxy.ts`. Cache Components are off, and per-user pages are dynamic.
- **Tests.** Database tests run on PGlite with a small Supabase `auth` stand-in, and the same migrations are applied to the real database.
- **Secrets at rest.** Teacher bank/UPI details are AES-256-GCM encrypted, with the key in `BANK_DETAILS_ENCRYPTION_KEY`. Student PINs are stored as scrypt hashes in a server-only table.
- **Not done yet.**
  - A dev-only `seed` script.
  - A nonce-based CSP (basic security headers are on).
  - Admin TOTP.
  - Sentry wiring (`SENTRY_DSN` placeholder).

## [CONFIRM WITH CA/LAWYER]

These are configurable placeholders and are **not legally verified**:

- `tax_rate_pct` (0). The receipt shows tax only if set, and labels it.
- `guarantee_days` (14).
- The `consent_version` / `teacher_agreement_version` (`v0-draft`) values, and the text of Terms, Privacy, Refund and the Teacher Agreement (marked "Draft" on every page).
- Data retention after a "delete my data" request.
