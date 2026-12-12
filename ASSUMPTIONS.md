# Assumptions

Decisions taken without an explicit answer from the founder, so the build could continue overnight. Change any of them by telling the builder.

## Founder answers (1 Dec 2026)

- **Name and contact.** The brand is "Sarita Tuition Bureau". The support WhatsApp number is +91 96530 43939.
- **Roles.** The founder's father gets the **admin** role, which allows everything. The `ops` role exists for future helpers: no refunds, no settings, no role changes, no payout CSV.
- **Commission.** The default is **15%**. It is editable in Settings and per enrollment.
- **Landing price line.** The landing page says "fees from ₹2,000/month" (constant `FEES_FROM_PAISE` in `src/lib/config.ts`).
- **Student login.** Removed in v1.1 (12 Dec 2026). The spec says students have no login in v1, and a 4-digit PIN on children's data was a weak point. The `student_pins` table is dropped by the v1.1 migration.
- **App.** The app is a PWA now, with the Play Store app as a TWA of the same site (`docs/android-app.md`).

## Product decisions made by the builder

- **Scope.** Classes 1–12, boards CBSE, ICSE and UP Board, 11 subjects, and 21 Varanasi areas plus "Other". All are editable in Settings. (Classes 11–12 and physics/chemistry/biology were added in v1.1.)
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

## v1.1 decisions (founder: "sab approved", 12 Dec 2026)

Details in PROJECT_SPEC.md Section 18.

- **Home + online.** Online means live 1-on-1 video classes only. Group batches stay out of scope (PW Vidyapeeth already runs batches in Varanasi, and batches need different billing).
- **Modes per class.** Classes 1–5 home only, 6–10 home or online, 11–12 online only. Stored as `modes` on each entry of `supported_classes`, so the admin can change it.
- **Who teaches online.** Only Varanasi teachers verified in person by the team. A teacher can do home, online or both (`teaches_home`, `teaches_online`).
- **Online fee.** Suggested at 20% below the home fee (`online_fee_discount_pct`), rounded down to ₹50. The admin sets the actual fee per enrollment. The commission stays 15% for both.
- **Meeting links.** Any https link (Google Meet, Zoom). The team should create links from a company Google account, not the teacher's own, so a link can be closed when a teacher is replaced. *Check Google Meet's free-plan rules (host admission, time limits) with one real class before launch.*
- **Join tracking.** Teachers and parents open online classes through the app (`/api/join`), never through the raw link. The first teacher join is the arrival time and sets the late flag. The join window opens `join_window_before_min` (15) minutes before the start and closes 30 minutes after the end.
- **Hybrid.** An assignment can be hybrid: home by default, and staff can move one class online (rain, flood, fog, festival crowds) from Admin → Today.
- **Backup teacher ("class kabhi miss nahi hogi").** Staff can hand one class to an approved online teacher (preferably in the backup pool, `backup_online`). That class is paid to the backup teacher at the same per-class value and commission; the assigned teacher is not paid for it. The backup teacher does not see the home address. Parent and backup teacher get a WhatsApp.
- **Sarita neutral tests.** Staff enter test scores with `source = 'sarita'` (Admin → Sarita tests). Teachers can still enter their own tests, which are labelled teacher tests. When Sarita tests exist, the dashboard and report card use them for "baseline vs now" and show a "Sarita test" label.
- **Result guarantee [CONFIRM WITH CA/LAWYER].** After `result_guarantee_months` (3) from the start, the first Sarita baseline is compared with the latest Sarita monthly test taken on or after the check date. Below `result_guarantee_min_improvement_pts` (10 percentage points), the admin can credit Sarita's commission for the latest paid month to the parent, once per assignment. Teacher pay is not touched.
- **Guarantee change.** Teacher replacement is free at any time. A refund can be requested only inside `guarantee_days` (14). The database enforces this (`parent_request_replacement`).
- **Transparency.** `commission_pct` is now a public setting. Parents see the fee split (teacher 85% / Sarita 15%) on their dashboard, and the landing page states the teacher share.
- **Not built (next).** "Mohalla batch" (2–3 children of one colony at one home) is the next experiment after the pilot; it needs per-child billing.

## Pilot SMS via an Android phone (founder decision, 12 Dec 2026)

- The founder has a DLT registration but cannot pay the ₹5,900 yearly fee yet, so the pilot may send OTPs from an Android phone (`SMS_PROVIDER=gateway`, textbee). It is an ordinary-SIM message, outside DLT, and TRAI treats OTPs as commercial messages. The risk (a barred SIM) was explained and accepted for the pilot.
- Safeguards: use a dedicated SIM; daily cap 80 (`SMS_GATEWAY_DAILY_CAP`, max 100); refused in production unless `SMS_GATEWAY_ALLOW_PRODUCTION=true`; Supabase test numbers stay as a fallback for staff.
- **Exit:** pay the DLT fee, set `SMS_PROVIDER=msg91`, and remove the gateway variables. See `docs/auth.md`.

## Technical

- **OTP.** Login uses Supabase phone auth with a Send SMS hook to MSG91 (`docs/auth.md`). Verify the MSG91 Flow template variable name with one real SMS.
- **Next.js setup.** Next.js 16 with `proxy.ts`. Cache Components are off, and per-user pages are dynamic.
- **Tests.** Database tests run on PGlite with a small Supabase `auth` stand-in, and the same migrations are applied to the real database.
- **Secrets at rest.** Teacher bank/UPI details are AES-256-GCM encrypted, with the key in `BANK_DETAILS_ENCRYPTION_KEY`.
- **Not done yet.**
  - A dev-only `seed` script.
  - A nonce-based CSP (basic security headers are on).
  - Admin TOTP.
  - Sentry wiring (`SENTRY_DSN` placeholder).

## [CONFIRM WITH CA/LAWYER]

These are configurable placeholders and are **not legally verified**:

- `tax_rate_pct` (0). The receipt shows tax only if set, and labels it.
- `guarantee_days` (14).
- The result guarantee (`result_guarantee_months` 3, `result_guarantee_min_improvement_pts` 10) and its wording on the landing page and Refund Policy.
- The `consent_version` / `teacher_agreement_version` (`v0-draft`) values, and the text of Terms, Privacy, Refund and the Teacher Agreement (marked "Draft" on every page).
- Data retention after a "delete my data" request.
