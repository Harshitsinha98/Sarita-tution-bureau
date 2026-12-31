# WhatsApp: connect, templates, parent updates and Sarita AI

Same flow as the DSP Neuro Center portal: Sarita's own WhatsApp Business number is connected
through the **Codeskate Meta app** (Meta Tech Provider) with Embedded Signup. No tokens are copied by hand.

```
Admin > Settings > WhatsApp > Connect with Facebook
   └─ Meta popup (Codeskate app): log in, pick/create Sarita's business portfolio, add the number
        └─ server: code → business token (stored AES-256-GCM encrypted, whatsapp_connection)
                   register number (new numbers only) → WABA webhook override → our URL
Submit templates ── login code (sarita_login_otp) + 13 parent/teacher updates, Hindi + English
Login codes ────── Supabase Send SMS hook → WhatsApp template (SMS fallback)
Parent updates ─── notification queue → approved template (wa.me manual link if anything fails)
Parent replies ─── webhook → Sarita AI answers from that parent's own data, or alert for the team
```

## One-time setup (Codeskate Meta app owner)

1. Meta developer dashboard, Codeskate app:
   - *App settings > Basic*: copy **App ID** and **App secret**.
   - *App domains*: add `sarita-tuition-bureau.saritatuition.workers.dev`.
   - *Facebook Login for Business > Settings > Allowed domains for the JavaScript SDK*: add
     `https://sarita-tuition-bureau.saritatuition.workers.dev`.
   - *WhatsApp > Embedded Signup Builder*: an existing configuration can be reused (for example the
     one DSP uses), or create one with `whatsapp_business_management` and
     `whatsapp_business_messaging`. Copy its **Configuration ID**.
2. Cloudflare (Workers > sarita-tuition-bureau > Settings > Variables and Secrets):
   `META_APP_ID`, `META_ES_CONFIG_ID` (text) and `META_APP_SECRET` (**secret**).
3. Database: run `supabase/migrations/20261231000300_whatsapp_connection.sql` (Admin > Settings >
   System status lists anything missing).

## Connect (Sarita admin, about 5 minutes)

Admin > Settings > WhatsApp:

1. Choose **Existing WhatsApp Business app number** (the phone app keeps working) or **New number**
   (choose a 6-digit PIN first; Meta verifies the number by SMS or call).
2. **Connect with Facebook**, finish Meta's popup.
3. **Submit templates**. Meta usually approves within minutes to a day; statuses show on the same card.
4. When `sarita_login_otp` shows **APPROVED**, turn on **WhatsApp OTP login**.
5. Optional: turn on **Sarita AI replies to parents** (needs `OPENAI_API_KEY`).

Until Meta verifies Sarita's business portfolio, a number can start conversations with 250 unique
people per 24 hours. Verify with GST/Udyam/registration when convenient.

## Parent updates

Existing notification templates (weekly summary, fee reminder, receipt, report card, demo, backup
teacher, …) go out automatically once WhatsApp is connected and the parent has opted in. The Meta
template body is built from `messages/<lang>/notify.json`; variables are numbered in the order they
appear in each language. Bodies that would start or end with a variable get a short
"Sarita Tuition Bureau" line, because Meta rejects those. `generic` is not submitted (body would be
only a variable) and stays a manual wa.me message.

## Sarita AI on WhatsApp

When a parent messages Sarita's number:

- **Known parent, AI on:** the model gets that parent's own data only (next classes, last 5 classes
  with topic/homework, this month's attendance, fee due with pay link, Sarita test %). Children and
  teachers are sent as `{C1}`/`{T1}` and names are filled in by the server. Model: `OPENAI_MODEL`
  (default `gpt-4o-mini`). It must hand over (`escalate`) for reschedules, cancellations, refunds,
  complaints, safety, or anything not in the data: the parent gets the reply and the team gets an
  alert (`whatsapp_question`, one per number per hour).
- **Known parent, AI off / no key / daily cap reached** (`whatsapp_ai_daily_limit`, default 15):
  fixed "our team will contact you" reply (once per 2 hours) and an alert.
- **Unknown number:** one welcome per day with the request link, and a low-priority alert (new lead).
- **STOP / band:** opt-out, no reply.

Replies are free-form text inside Meta's 24-hour customer-service window. Every message in and out is
logged in `whatsapp_messages` (staff can read; only the server writes).

## Costs (Meta India rate card from 1 Oct 2026, before 18% GST)

- Login code (authentication) and updates (utility): ₹0.115 per delivered message (≈ ₹0.136 with GST).
- Replies to parents inside the 24-hour window: first 1,000 per month free, then ₹0.115 each.
- Sarita AI (gpt-4o-mini): a fraction of a rupee per reply.

## Privacy

Messages pass through the Codeskate Meta app, so Codeskate acts as a data processor for Sarita. Keep
a short data-processing agreement between Codeskate and Sarita. The parent's own message text is sent
to OpenAI when AI replies are on; mention this in the privacy notice.
