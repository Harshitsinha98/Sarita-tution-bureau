# Sarita Tuition Bureau — Managed Home Tuition Platform (Varanasi, India)

Spec v1.1 (v1.0 plus Section 18: home + online classes, backup teacher, neutral tests), written for an AI coding assistant. Brand name chosen by the founder: **Sarita Tuition Bureau**. Deviations from this spec agreed with the founder are recorded in `ASSUMPTIONS.md` (for example, default commission 15%).

---

## 0. Instructions to the AI builder (read first)

1. Read this whole file before writing code.
2. Build **milestone by milestone** (Section 14). After each milestone: run typecheck, lint and tests, give a short summary, list assumptions, then **stop and wait for "go ahead"**.
3. If something is ambiguous, pick the safest option, state the assumption in one line, and record it in `ASSUMPTIONS.md`. Ask questions only if they block you (max 5 at a time).
4. Never hard-code secrets. Use `.env` and commit a `.env.example`. Never log OTPs, tokens, or signed document URLs.
5. No fake data in production code paths. Provide a separate `seed` script for development only.
6. All user-facing text lives in i18n files (`hi` default, `en` toggle). No hard-coded strings in components.
7. Anything marked **[CONFIRM WITH CA/LAWYER]** (tax, refunds, contracts, data protection) must be configurable or a clearly labelled placeholder, never presented as legally verified.
8. Prefer boring, well-documented libraries. Keep the code simple enough for a solo founder to maintain.

---

## 1. Product summary

A **managed** home and online tuition service for parents in Varanasi (online 1-on-1 classes since v1.1, Section 18). Parents do **not** browse a list of teachers. They submit a request; the operations team matches **one verified teacher**; the parent attends a **free demo**, **prepays monthly**, and then receives **clear progress updates** through WhatsApp and a simple parent web app. Parents pay the company; the company pays teachers after parent-confirmed sessions and keeps a commission.

**Why parents choose it over local bureaus and listing sites:**
- Verified teachers, a free demo, and a replacement or refund guarantee in the first 14 days.
- Every class is tracked: teacher arrival time, topic taught, homework, test scores.
- A monthly report card showing **baseline vs now** (measured improvement, not vague praise).
- Instant alert and replacement offer if a teacher is late or absent.

**Why teachers stay:** steady monthly pay, new students without finding them, ratings that bring more students.

**Stage:** pilot of about 10 to 50 students, run by a solo founder who works a full-time job, with his father (retired railway officer, in Varanasi) handling on-the-ground verification. The system must work **before** WhatsApp API approval and **before** automated payouts exist (see fallbacks).

---

## 2. Users and roles

| Role | Who | Login | Can do |
|---|---|---|---|
| **Admin** | Founder, operations (father) | Email + password (+ optional TOTP) | Everything: pipeline, teachers, matching, payments, payouts, reports, settings |
| **Teacher** | Verified tutor | Phone OTP | See assigned students, mark sessions, enter marks, see own earnings |
| **Parent** | Parent or guardian | Phone OTP | Request tuition, view child progress, pay, confirm sessions, rate, request replacement |

Students have **no login** in v1. Admin can create `ops` sub-users with limited permissions (no refunds, no settings).

---

## 3. Business rules (all editable in `app_settings`, with these defaults)

| Key | Default | Meaning |
|---|---|---|
| `commission_pct` | 20 | Company share of each fee; overridable per assignment |
| `demo_free` | true | First demo class is free |
| `guarantee_days` | 14 | Replacement or refund window from first paid session |
| `late_threshold_min` | 10 | Teacher arrival later than this after scheduled start is "late" |
| `no_show_alert_min` | 30 | Alert if session is not marked this long after scheduled start |
| `auto_confirm_hours` | 48 | Parent confirmation auto-completes unless disputed |
| `fee_reminder_days_before` | 3 | Days before cycle end to remind parent |
| `marks_drop_alert_pct` | 15 | Alert if monthly score drops by at least this much |
| `homework_low_pct` | 50 | Alert if homework completion is below this two weeks in a row |
| `max_students_per_teacher` | 6 | Soft cap used by matching |
| `reschedule_notice_hours` | 6 | Cancellation with at least this notice is rescheduled, not counted |
| `tax_rate_pct` | 0 | **[CONFIRM WITH CA/LAWYER]** applied to receipts only if set |
| `kpi_demo_to_paid_target` | 50 | Editable placeholder targets for the KPI page |
| `kpi_month2_renewal_target` | 60 | Editable placeholder targets for the KPI page |

**Money rules**
- Store all amounts as **integer paise**. Never use floats for money.
- A billing cycle has `sessions_planned` and `amount_paise`. Per-session value = amount ÷ sessions_planned.
- **Teacher payout** for a cycle = Σ (parent-confirmed or auto-confirmed sessions held) × per-session value × (1 − commission).
- Sessions missed by the teacher are not paid; their value becomes a **credit** for the parent's next cycle (or a refund if the parent leaves).
- A student-absent session with less than `reschedule_notice_hours` notice counts as delivered.
- New teachers can be paid weekly for their first 4 weeks (setting `new_teacher_weekly_payout`), then monthly.

---

## 4. Tech stack (use unless you have a strong reason not to)

- **Frontend and API:** Next.js (App Router) + TypeScript + Tailwind CSS, mobile-first, installable **PWA**.
- **Database, auth helpers, storage:** Supabase (Postgres, Row Level Security, Storage). **Region: Mumbai (ap-south-1).**
- **Payments:** Razorpay (test mode first). Payment Links or Orders + Checkout, plus webhooks.
- **Messaging:** Meta WhatsApp Cloud API (approved templates); MSG91 for OTP and critical SMS (Airtel DLT templates already registered by the founder).
- **Hosting:** Vercel. Scheduled jobs via Vercel Cron or Supabase `pg_cron` + Edge Functions.
- **Validation:** `zod` on every API input. **Tests:** Vitest (unit), Playwright (one happy-path e2e), plus RLS policy tests.
- **Images and PDFs:** `satori` + `resvg` (or `@vercel/og`) for the report-card image, with Noto Sans Devanagari embedded.
- **Fonts:** Noto Sans Devanagari + a clean Latin sans-serif. Large tap targets, readable on cheap Android phones on slow networks.

---

## 5. End-to-end flow (the product)

1. **Request:** Parent opens the landing page, fills a short form (child's first name, class, board, subjects, area/locality, preferred time, budget band, parent phone) and gives consent. Phone is verified by OTP.
2. **Match:** Admin sees the request. The system suggests the top 3 teachers (Section 6.3). Admin picks **one** and sends an offer.
3. **Teacher offer:** Teacher accepts or declines in-app (or via WhatsApp link). Decline returns the request to the admin.
4. **Demo:** Admin schedules a free demo. The parent receives the teacher's profile card (photo, qualification, experience, "verified" badge) and the slot.
5. **Baseline:** At or just after the demo, a short baseline test score is recorded per subject (teacher or admin enters it).
6. **Prepay:** If the parent likes the demo, admin creates the enrollment (monthly fee, sessions per month, schedule). The parent pays via Razorpay link. The webhook activates the enrollment.
7. **Sessions:** Each scheduled session appears on the teacher's "Today" screen. After class, the teacher marks it in 3 taps (Section 6.4).
8. **Parent confirmation:** Parent gets a 1-tap WhatsApp/link confirm ("Class hui? Haan / Nahi"). Auto-confirm after 48 hours unless disputed.
9. **Updates:** per-class note (short), Sunday weekly summary, 1st-of-month report card.
10. **Alerts:** late or absent teacher, repeated missed homework, falling marks, upcoming fee.
11. **Guarantee:** within 14 days the parent can tap "Replace teacher / refund". Admin handles it with a reason code.
12. **Renewal:** reminder 3 days before cycle end, a new payment link, and a 1-tap rating plus "any problem?" box each month, with a 48-hour admin response timer.
13. **Payout:** at cycle end the system calculates each teacher's payout. Admin exports the payout sheet, pays by bank/UPI, and records the UTR.

---

## 6. Features by module

### 6.1 Public site (Hindi default, English toggle)
- Landing page: how it works, guarantee, sample report card image, FAQ, request form.
- Pages: Terms, Privacy Policy, Refund & Guarantee Policy (placeholders for lawyer review **[CONFIRM WITH CA/LAWYER]**).
- Teacher application page (separate form, see 6.2).
- Capture UTM parameters on requests to measure which ads and flyers work.

### 6.2 Teacher onboarding and verification
- Application: name, phone (OTP-verified), photo, subjects, classes, boards, qualification, experience, localities served, availability grid, expected hourly or monthly rate, bank/UPI details (for payouts), 2 references (name + phone).
- Documents: government ID image, qualification proof (private storage; show only last 4 digits in UI).
- Status pipeline: `applied → documents_verified → interview_or_demo_done → approved | rejected | blocked`.
- Admin checklist per teacher: ID checked, references called, demo/interview notes, optional police-verification flag.
- Teacher signs the **Teacher Agreement** by in-app acceptance (timestamp + version). Text is a placeholder **[CONFIRM WITH CA/LAWYER]**. Include a clause that all payments run through the platform.

### 6.3 Matching
- Hard filters: approved status, subject, class, board.
- Score: same locality/pincode, availability overlap, rating, current load below `max_students_per_teacher`, experience. Weights live in code constants with a unit test.
- Admin always makes the final choice. Show **why** each teacher was suggested.
- Log every offer: sent, accepted, declined (with reason).

### 6.4 Session tracking (teacher side)
- "Today" screen: sessions with student first name, class, time, locality (exact address only after assignment is accepted).
- **3-tap marking:** (1) Aaya / Nahi aaya (arrival time auto-captured, late flag auto-set), (2) topic taught (dropdown by subject and class + optional free text), (3) homework given (yes/no + short text).
- Homework completion for the **previous** homework is marked at the next session: done / partial / not done.
- Optional: enter test marks (assessment).
- "My earnings": confirmed sessions, pending confirmation, expected payout, payout history.
- Works on slow networks: optimistic UI, offline queue for the session mark, retry on reconnect.

### 6.5 Parent web app (PWA)
- Child dashboard: next class, this month's attendance %, homework %, latest test score, a progress chart (baseline → monthly tests).
- Timeline of sessions: date, teacher on time or late, topic, homework.
- Monthly report cards (view and download image/PDF).
- Payments: cycle status, receipts, credits, next renewal date.
- Actions: confirm or dispute a session, rate monthly, **Replace teacher / request refund**, contact support, language toggle.
- No teacher phone number is ever shown. Contact goes through the platform (phone bridge is Phase 2).

### 6.6 Admin dashboard
- **Pipeline board:** new request → matched → demo scheduled → demo done → paid → active → at-risk → churned.
- **Today:** all sessions with status, plus unmarked sessions past `no_show_alert_min`.
- **Alerts queue:** teacher late/no-show, disputes, low ratings (≤ 3), low homework, marks drop, overdue fees, 48-hour response timers.
- **Teachers:** pool, verification checklist, load, ratings, no-show rate, block/unblock.
- **Payments:** cycles, paid/overdue, refunds (admin-only, reason required), credits.
- **Payouts:** per-cycle payout table, CSV export (name, UPI/bank, amount, cycle), mark paid with UTR.
- **Reports:** generate or regenerate report cards, preview, send.
- **Settings:** all keys from Section 3, message templates, subjects/topics catalog, localities.
- **KPIs (Section 12).**

---

## 7. Notifications

Build a provider-agnostic `NotificationService` with channels:
- `whatsapp` — Meta Cloud API, approved templates only outside the 24-hour window. Queue, retry with backoff, store delivery and read status from webhooks, respect opt-in/opt-out.
- `sms` — MSG91 (OTP and a few critical alerts, DLT-approved templates).
- `manual_whatsapp` — **fallback until the API is approved:** the admin screen shows each pending message with a ready-to-send `wa.me` deep link, copy button, and "mark sent". The rest of the system must work with this fallback.

All notifications are written to `notification_log` (channel, template, status, error, timestamps).

**Templates (parent-facing copy is Hinglish; keep each short, first line carries the key fact):**
- `session_confirm_request` — "Aaj {child} ki class hui? Haan / Nahi" (link buttons)
- `weekly_summary`:
  ```
  Namaste! {child} ka is hafte ka update:
  ✅ Classes: {held}/{planned} hui, teacher {on_time_text}
  📘 Padha: {topics}
  ✍️ Homework: {hw_done}/{hw_total} complete
  👍 Achha: {positive}
  🎯 Focus: {focus}
  Agle hafte: {next_plan}
  ```
- `teacher_late_alert` — late/absent notice with replacement offer
- `fee_reminder`, `payment_receipt`, `renewal_reminder`
- `monthly_report` — report-card image/document + 2-line summary
- `teacher_offer`, `demo_scheduled`, `payout_done`

---

## 8. Data model (Postgres; every table has `id uuid`, `created_at`, `updated_at`)

- `profiles` — id (= auth user), role (`admin|ops|teacher|parent`), full_name, phone, language (`hi|en`), whatsapp_opt_in, consent_version, consent_at
- `parents` — profile_id, locality, pincode, address (restricted visibility)
- `students` — parent_id, first_name, class, board, school_optional, notes
- `teachers` — profile_id, photo_path, qualification, experience_years, subjects[], classes[], boards[], localities[], availability jsonb, rate_expected_paise, bank_or_upi jsonb (encrypted), status, rating_avg, rating_count, new_teacher_weekly_payout
- `teacher_documents` — teacher_id, type, storage_path (private), id_last4, verified_by, verified_at
- `teacher_references` — teacher_id, name, phone, called_by, called_at, notes
- `requests` — parent_id, student_id, subjects[], preferred_slots, budget_band, locality, utm jsonb, status, assigned_admin
- `offers` — request_id, teacher_id, status (`sent|accepted|declined|expired`), decline_reason
- `demos` — request_id, teacher_id, scheduled_at, outcome (`pending|liked|not_liked|no_show`), notes
- `assignments` — student_id, teacher_id, subjects[], schedule jsonb, fee_paise_per_cycle, sessions_per_cycle, commission_pct, status (`pending_payment|active|paused|ended`), started_at, guarantee_ends_at
- `billing_cycles` — assignment_id, cycle_no, period_start, period_end, sessions_planned, amount_paise, credit_applied_paise, tax_paise, status (`due|paid|overdue|refunded|partially_refunded`), razorpay_link_id, paid_at
- `payments` — billing_cycle_id, razorpay_payment_id (unique), amount_paise, method, status, raw_payload jsonb
- `refunds` — payment_id, amount_paise, reason_code, requested_by, razorpay_refund_id, status
- `sessions` — assignment_id, scheduled_start, scheduled_end, status (`scheduled|held|teacher_absent|student_absent|cancelled|rescheduled`), teacher_marked_at, arrival_at, is_late, topic_ids[], topic_text, homework_given bool, homework_text, parent_confirmation (`pending|confirmed|disputed|auto_confirmed`), parent_confirmed_at, dispute_reason, payout_eligible bool
- `homework` — session_id, due_date, completion (`done|partial|not_done|unmarked`), marked_at
- `assessments` — assignment_id, type (`baseline|monthly|adhoc`), subject, score, max_score, taken_on, notes
- `monthly_reports` — assignment_id, period_start, period_end, metrics jsonb, teacher_remark, parent_action, next_plan, image_path, pdf_path, sent_at
- `alerts` — type, assignment_id/teacher_id, severity, status (`open|acknowledged|resolved`), due_by, resolved_by, notes
- `replacements` — assignment_id, reason_code, outcome (`new_teacher|refund`), handled_by
- `feedback` — assignment_id, rating 1–5, comment, response_due_at, responded_at
- `payouts` — teacher_id, cycle_ref, gross_paise, commission_paise, net_paise, status (`pending|paid`), utr, paid_at
- `notification_log`, `audit_log` (who viewed or changed documents, payments, payouts), `app_settings`, `topics_catalog`, `localities`, `otp_attempts`

Add sensible indexes (phone, status, scheduled_start, razorpay ids) and unique constraints for idempotency.

---

## 9. Security and privacy

- **RLS on every table.** Parent sees only their own children. Teacher sees only assigned students and sessions. Admin/ops see by role. Service-role key is used only in server code. Include automated RLS tests.
- **OTP:** 6 digits, hashed at rest, 5-minute expiry, max 5 attempts, rate-limited per number and per IP (max 3 sends per 10 minutes). Do not reveal whether a number is registered.
- **Children's data minimisation:** first name, class, board only (school optional). Parent consent captured at signup with text version and timestamp. Provide a "delete my data" request flow. Do not add third-party trackers or ad pixels on logged-in pages. **[CONFIRM WITH CA/LAWYER]** against India's data-protection requirements for children's data.
- **Documents:** private Storage bucket, short-lived signed URLs, every admin view written to `audit_log`.
- **Contact privacy:** no phone numbers exposed between parent and teacher. Exact home address visible to a teacher only after they accept an assignment.
- **Webhooks:** verify signatures (Razorpay `X-Razorpay-Signature`, Meta signature), process idempotently by event id, store raw payloads.
- General: security headers, CSRF protection for cookie sessions, input validation with `zod`, no secrets in client bundles, dependency audit in CI.

---

## 10. Integrations

**Razorpay**
- Test mode first; `RAZORPAY_MODE=test|live`.
- Create a payment link (or order) per billing cycle with a notes field carrying `billing_cycle_id`.
- Handle `payment_link.paid`, `payment.captured`, `payment.failed`, `refund.processed`. On success: mark cycle paid, activate assignment if `pending_payment`, generate receipt, notify parent.
- Admin-initiated refunds via API with a required reason code.
- Daily reconciliation job comparing Razorpay payments with local records.
- Do **not** build Razorpay Route yet (see Phase 2).

**Meta WhatsApp Cloud API:** template manager screen listing approved templates and their variables, sending service, status webhooks, opt-in tracking.

**MSG91:** OTP and a few DLT-approved transactional templates, behind the same notification interface.

**Auth bridge:** Use Supabase Auth for admins (email/password). For parents and teachers implement phone OTP via MSG91 server-side and mint a session so RLS works with `auth.uid()` (for example, a custom JWT signed with the project JWT secret). Document the chosen approach in `docs/auth.md`.

---

## 11. Scheduled jobs (idempotent, safe to re-run)

| Job | When | What |
|---|---|---|
| `generate_sessions` | Daily | Create next 14 days of sessions from assignment schedules |
| `no_show_check` | Every 10 min | Open an alert and notify parent if a session is unmarked `no_show_alert_min` after start |
| `auto_confirm` | Hourly | Auto-confirm sessions after `auto_confirm_hours` unless disputed |
| `weekly_summary` | Sunday 6 PM IST | Build and send weekly summaries |
| `fee_reminders` | Daily 9 AM IST | Send reminders `fee_reminder_days_before` days before cycle end; mark overdue |
| `monthly_reports` | 1st of month | Generate report cards, queue notifications |
| `payout_calc` | Cycle end | Compute payouts per teacher and cycle |
| `alert_rules` | Daily | Homework-low and marks-drop alerts, feedback response timers |
| `reconcile_payments` | Daily | Razorpay vs local payments |

All times in **IST (Asia/Kolkata)**; store timestamps in UTC.

---

## 12. KPI page (admin)

Show with trend and targets from settings: requests per week, **demo → paid conversion**, **month-2 renewal rate**, active students, teacher no-show rate, average admin response time to complaints, replacement rate, gross margin (fees − payouts), cost per paid student (admin can enter monthly ad spend manually), requests by UTM source.

---

## 13. Non-functional requirements

- Mobile-first. Test at 360 px width and with throttled "Slow 3G".
- Core pages under about 200 KB JS where feasible. Large touch targets. Hindi text is never clipped or broken.
- Accessibility basics: labels, contrast, focus states.
- Error monitoring (e.g., Sentry free tier) and structured logs without personal data.
- `README.md` with setup, env vars, how to run jobs locally, and how to switch Razorpay and WhatsApp between test and live.
- A one-command `seed` for demo data (dev only), and database migrations committed to the repo.

---

## 14. Milestones and acceptance criteria

**M0 — Scaffold**
Next.js + TS + Tailwind project, Supabase connection, i18n (hi/en), PWA manifest, lint/test/CI, `.env.example`, `ASSUMPTIONS.md`.
*Done when:* app runs locally, language toggle works, CI passes.

**M1 — Schema, roles, auth, RLS**
Migrations for Section 8, RLS policies, admin email login, phone OTP (MSG91 with a dev-mode stub), role-based routing.
*Done when:* RLS tests prove a parent cannot read another parent's data and a teacher cannot read unassigned students; OTP rate limits work.

**M2 — Public request form and admin pipeline**
Landing page, request form with consent and OTP, admin pipeline board, request detail.
*Done when:* a parent can submit a request and it appears in the admin pipeline with UTM data.

**M3 — Teacher onboarding and verification**
Application form, private document upload, admin verification checklist, status changes, agreement acceptance.
*Done when:* a teacher can apply, admin can approve, and document access is audit-logged.

**M4 — Matching, offers, demo**
Suggestion engine with explanation, offer/accept/decline, demo scheduling, teacher profile card for parent, baseline score entry.
*Done when:* admin can take a request to "demo done" with unit tests on the scoring.

**M5 — Enrollment and payments (Razorpay test mode)**
Assignment creation, billing cycles, payment links, signature-verified webhooks, receipts, refunds, credits.
*Done when:* a test payment activates the assignment exactly once even if the webhook is replayed.

**M6 — Sessions, confirmation, parent portal**
Session generation, teacher 3-tap marking, late flag, parent confirm/dispute, parent dashboard and timeline.
*Done when:* a full class cycle (mark → parent confirm → shows in parent timeline) works end to end on a mobile viewport.

**M7 — Notifications**
`NotificationService` with WhatsApp, SMS, and the `manual_whatsapp` fallback; templates; delivery logging.
*Done when:* all Section 7 templates can be sent (or queued as manual links) and logged.

**M8 — Assessments and report cards**
Baseline/monthly tests, metrics, report-card image/PDF with Devanagari font, sending, parent download.
*Done when:* a report card shows attendance %, homework %, test trend, baseline vs now, teacher remark, and next plan.

**M9 — Alerts, jobs, payouts**
All Section 11 jobs, alerts queue, replacement/refund workflow, payout calculation (with unit tests for credits and partial cycles), CSV export, mark-paid with UTR.
*Done when:* a teacher no-show produces an alert and a parent message within `no_show_alert_min`, and payout totals match a hand-calculated example.

**M10 — KPIs and hardening**
KPI page, audit-log viewer, security review checklist, performance pass, Playwright happy-path test, README finalised.
*Done when:* e2e passes and the deployment checklist in the README is complete.

---

## 15. Out of scope for v1 (Phase 2+)

- Masked phone bridge between parent and teacher (Plivo) with recording notice and consent
- RazorpayX automated teacher payouts; Razorpay Route (needs eligibility under RBI payment-aggregator rules)
- Native mobile apps (consider a Capacitor wrapper later)
- Group batches and "mohalla batches" (2–3 children at one home), parent–teacher chat. (Online 1-on-1 classes moved into v1.1, see Section 18.)
- Multi-city support, teacher subscription or lead fees, AI-generated insights

---

## 16. Environment variables (document each in `.env.example`)

```
NEXT_PUBLIC_APP_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_JWT_SECRET=
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
MSG91_AUTH_KEY=
MSG91_OTP_TEMPLATE_ID=
MSG91_SENDER_ID=
CRON_SECRET=
SENTRY_DSN=
```

---

## 17. Open questions for the founder (answer before or during M0)

1. Brand name, logo, and domain.
2. Launch scope: which classes and boards (for example CBSE and UP Board, classes 6–10), and which Varanasi localities first?
3. Fee bands per class, and the commission percentage you want.
4. GST/business registration status and the business bank account. **[CONFIRM WITH CA/LAWYER]**
5. WhatsApp Business number and Meta API approval status; MSG91 sender and DLT template IDs.
6. Who is the first admin/ops user, and what exactly should ops (father) be allowed to do?
7. Final text for Terms, Privacy Policy, Refund/Guarantee Policy and Teacher Agreement, reviewed by a professional.

---

## 18. v1.1 additions: home + online, no missed class, neutral tests (agreed 12 Dec 2026)

The founder approved these after a review of the Varanasi market (local bureaus already offer verified tutors, free demos and free teacher changes; PW Vidyapeeth runs group batches). Decisions and defaults are in `ASSUMPTIONS.md` ("v1.1 decisions").

### 18.1 Home, online and hybrid
- A **request** asks for `home`, `online` or `either`. Allowed modes come from `supported_classes[].modes` (default: class 1–5 home, 6–10 both, 11–12 online). The area is required unless the request is online only.
- A **teacher** teaches at home, online or both (`teaches_home`, `teaches_online`). Online-only teachers need no areas.
- An **assignment** is `home`, `online` or `hybrid`, with a `meeting_url` (https) for online and hybrid. Each **session** is `home` or `online` and may override the link.
- Online classes open only through the app (`POST /api/join` → `join_session`), which records `teacher_joined_at` / `parent_joined_at`. The teacher's first join is the arrival time and sets the late flag, so no-show alerts work the same way for online classes.
- Staff can move a single class between home and online (hybrid days) from Admin → Today.
- Online fees are suggested `online_fee_discount_pct` (20%) below home fees. Classes 11–12 add physics, chemistry and biology.

### 18.2 Matching
- Hard filter: the teacher must be able to teach in the requested mode.
- Online requests ignore the area and give every online teacher the full locality weight. "Either" requests prefer a nearby home teacher, then an online teacher at 80% of the locality weight. Unit tests cover all three.

### 18.3 "Class kabhi miss nahi hogi" (backup online teacher)
- Teachers can be put in a **backup pool** (`backup_online`, requires `teaches_online`).
- From Admin → Today, staff hand one class to an approved online teacher (`staff_assign_substitute`). The session becomes online with a link, the open no-show alert is acknowledged, and the parent and the backup teacher get a WhatsApp (`backup_teacher_assigned`, `backup_class_teacher`).
- The backup teacher sees and marks that one class (RLS `sessions_select_substitute`, `teacher_teaches_session`), but never the home address. The assigned teacher sees it as "covered by backup" and cannot mark it.
- **Payout:** the class is paid to the backup teacher at the same per-class value and commission (`payoutTeacherId`); the assigned teacher is not paid for it.

### 18.4 Sarita neutral tests and the result guarantee
- Staff record tests with `source = 'sarita'` (`staff_add_neutral_test`, Admin → Sarita tests). Teacher-entered tests stay `source = 'teacher'`.
- Metrics prefer Sarita tests for "baseline vs now"; the dashboard and report card label them.
- **Result guarantee [CONFIRM WITH CA/LAWYER]:** after `result_guarantee_months` (3), if the latest Sarita monthly test is less than `result_guarantee_min_improvement_pts` (10 points) above the first Sarita baseline, an admin credits Sarita's commission for the latest paid month (`credits.reason = 'result_guarantee'`, once per assignment). Teacher pay is never reduced.

### 18.5 Guarantee and transparency
- Teacher replacement is free at any time (`replacement_free_anytime`). Refunds can be requested only inside `guarantee_days`; `parent_request_replacement` rejects later refund requests.
- `commission_pct` is public. Parents see the split of their fee (teacher share and Sarita share), and the landing page states the teacher share.

### 18.6 Removed
- The student login (parent phone + PIN) and the `student_pins` table. Students have no login in v1 (Section 2).

### 18.7 Acceptance
- RLS/DB tests (`tests/db/online-hybrid.test.ts`): mode rules per class, enrollment needs an online-capable teacher and an https link, sessions inherit the mode, join records times and the late flag, other families cannot join, only staff assign backups, the backup teacher can mark and cannot see the address, only staff enter Sarita tests, refunds are refused after the window.
- Unit tests: matching by mode, mode helpers, join window, Sarita-test metrics, result guarantee, fee split, backup payout split.
