# Build report: Sarita Tuition Bureau (2 Dec 2026)

Live: https://sarita-tution-bureau.vercel.app · Code: GitHub `main` branch

## Kya bana

| Hissa | Kya kar sakte hain |
|---|---|
| **Website** | Landing page (trust points, WhatsApp update ka namoona, sample report card, FAQ), Hindi/English, request form (OTP + consent + ad source tracking), Terms/Privacy/Refund/Teacher Agreement (draft) |
| **Parent portal** | Bachche ka dashboard: agli class, hazri %, homework %, latest test, progress graph. Teacher card (photo, verified). Har class ka record, "Class hui? Haan/Nahi", class cancel karna. **Fees portal se Razorpay par pay**, receipt print/PDF, monthly report card + image download, rating, teacher badlo/refund, bachche ka PIN, "mera data hatao" |
| **Teacher panel** | Apply form (subjects, area, time grid, UPI/bank encrypted, 2 references, agreement), documents upload, approval status. Approve hone ke baad: aaj ki classes, "Pahunch gaya" (late flag automatic), 3-tap marking (topic, homework, pichla homework check). **Net na ho to bhi save hota hai.** Offers haan/na, demo ka pata, students ke test marks, kamai aur payout history |
| **Student panel** | Parent ka number + PIN se login. Homework "ho gaya" tick, marks graph, agli class |
| **Admin panel** | Home counters, alerts queue, request pipeline board, matching (top 3 teacher + kyun), offer, demo, baseline test, enrollment, aaj ki classes, students, teacher verification (documents audit-log ke saath), fees/payment links/manual payment/refund/credit, **teacher payouts (hisaab, CSV, UTR)**, WhatsApp messages queue, report cards, KPIs, settings, audit log |
| **Automatic jobs** | Classes banna, auto-confirm (48 ghante), fee/renewal reminder, overdue, no-show alert + parent ko message, Sunday summary, 1 tarikh ko report card, payout ka hisaab, homework/marks alerts, Razorpay se hisaab milana |
| **App** | Phone par "Install" (PWA). Play Store ke liye TWA setup taiyaar (`docs/android-app.md`) |

**Quality:** 178 automatic tests pass. Inmein yeh check hota hai:
- ek parent doosre ka data nahi dekh sakta;
- teacher sirf apne bachche dekhta hai;
- webhook do baar aaye to bhi payment ek hi baar lagta hai;
- payout ka hisaab haath se kiye example se milta hai.

Typecheck, lint aur build saaf hain, aur npm audit mein 0 kamzoriyan mili. Live database mein 33 tables hain, sab par security (RLS) lagi hai.

## Aapko kya karna hai (env vars Vercel mein)

Vercel → Settings → Environment Variables. Values `.env.example` mein samjhayi gayi hain.

1. `NEXT_PUBLIC_APP_URL` = `https://sarita-tution-bureau.vercel.app`
2. `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key), `SUPABASE_SERVICE_ROLE_KEY` (secret key)
3. Teen random secrets: `RATE_LIMIT_HASH_SECRET`, `APP_SIGNING_SECRET`, `CRON_SECRET`
4. `BANK_DETAILS_ENCRYPTION_KEY`: 32 bytes base64. Ise kahin safe likh kar rakhiye.
5. `SMS_PROVIDER=stub` (MSG91 aane tak), aur `SUPABASE_SMS_HOOK_SECRET`
6. `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
7. Redeploy kijiye, phir README ka "Go-live checklist" (Supabase phone login, SMS hook, Razorpay webhook, admin account).

## Zaroori security baatein

- **Supabase database password** chat mein do baar aaya hai. Supabase → Database → Reset password se badal dijiye. Mujhe ab iski zaroorat nahi.
- **Razorpay test secret** bhi chat mein aaya tha. Test mode mein paisa nahi katta, lekin live jaane se pehle nayi key banaiye.
- Purana Seoul wala Supabase project delete kar dijiye.

## Abhi kya baaki hai / aage

- **Legal text:** Terms, Privacy, Refund aur Teacher Agreement abhi draft hain, inhe vakil/CA se check karwana hai. Tax 0% hai.
- **WhatsApp API:** Meta approval ke baad templates banane hain (naam aur variables Admin → Messages par likhe hain). Tab tak har message ek click se aapke WhatsApp se jayega.
- **No-show alert:** har 10 minute wala check chalane ke liye README mein di gayi ek SQL line Supabase mein chalani hogi. Iske bina yeh check sirf shaam ko chalta hai.
- **Chhote kaam jo nahi hue:** dev seed script, admin ke liye 2-step login (TOTP), Sentry, strict CSP.
- **Report card image:** image mein labels Hinglish mein hain (library Hindi ke jode akshar theek se nahi banati). Report page par poori Hindi dikhti hai aur PDF print ho jata hai.
- **Live test:** asli OTP, payment aur WhatsApp ka end-to-end test keys daalne ke baad saath mein karna hai, kyunki abhi keys Vercel mein nahi hain.

## Pehla test kaise karein (keys daalne ke baad)

1. Supabase mein apna number test number bana kar `/request` se ek request bhejiye (OTP `123456`).
2. Ek doosre test number se `/teach/apply` par teacher ka form bhariye, aur admin se approve kijiye.
3. Admin → Requests → us request par offer bhejiye. Teacher ki taraf se haan, phir demo, outcome aur enrollment.
4. Parent portal → "Pay" → Razorpay test card/UPI se pay kijiye. Assignment "Chalu" ho jayega.
5. Admin → Today → "Classes banayein". Teacher panel se class mark kijiye. Parent ko confirm ka message Admin → Messages mein aayega.
