# Authentication design

## Who logs in how

| Role | Method | Where |
|---|---|---|
| Admin, Ops | Email + password (Supabase Auth). TOTP is planned for M10. | `/admin/login` |
| Parent, Teacher | Phone OTP (6 digits, SMS via MSG91) | `/login` |

After login every user goes to `/go`, which sends them to `/admin`, `/teacher` or `/parent` based on `profiles.role`.

## Chosen approach: Supabase phone auth + Send SMS hook

The spec suggested minting a custom JWT with `SUPABASE_JWT_SECRET`. We did **not** do that, because new Supabase projects sign tokens with asymmetric keys and the shared JWT secret is legacy. Instead:

1. The browser calls our route `POST /api/auth/otp/send`.
   - It checks the CSRF origin, validates the number with zod (Indian mobiles only), and checks the rate limits (3 sends per number and 3 per IP every 10 minutes).
   - It then calls `supabase.auth.signInWithOtp({ phone })`. The response is the same whether or not the number already has an account.
2. Supabase generates the OTP, stores only its hash, and calls our **Send SMS hook** at `POST /api/auth/sms-hook`.
   - The hook verifies the Standard Webhooks signature (`SUPABASE_SMS_HOOK_SECRET`).
   - It applies a second per-number limit, which also covers anyone calling Supabase Auth directly with the public key.
   - It sends the code through the MSG91 Flow API using your DLT template. The OTP is never logged or stored by us.
3. The browser calls `POST /api/auth/otp/verify`.
   - After 5 wrong codes per number in 10 minutes, the number is blocked until the window passes.
   - On success, `supabase.auth.verifyOtp` sets the session cookies. `auth.uid()` then works normally in RLS.
4. A database trigger creates the `profiles` row for each new auth user.
   - The role comes from `app_metadata.role`, which only the service role can set. Anyone else becomes `parent`.
   - Users cannot change their own role (a trigger blocks it; the RLS tests cover this).

### OTP rules (spec Section 9) and where they are enforced

| Rule | Enforced by |
|---|---|
| 6 digits, 5-minute expiry | Supabase Auth settings (set in dashboard, see README) |
| Hashed at rest | Supabase Auth |
| Max 5 wrong attempts | `otp_consume('verify')` in Postgres |
| Max 3 sends / 10 min per number and per IP | `otp_consume('send')`, plus `otp_consume('hook_send')` in the hook |
| Does not reveal registered numbers | Same response for new and existing numbers |

All limits are rows in `app_settings` (`otp_send_max`, `otp_ip_send_max`, `otp_verify_max`, `otp_window_min`, ...). Phones, emails and IPs are stored only as HMAC hashes (`RATE_LIMIT_HASH_SECRET`).

### Dev-mode stub

`SMS_PROVIDER=stub` sends nothing and never prints the code. To log in during development, use Supabase test numbers:

- **Local:** `supabase/config.jsonc` has `test_otp` entries. `919999900001`, `...02` and `...03` all accept `123456`.
- **Hosted:** add test numbers under Authentication > Providers > Phone.

The stub refuses to run when `NODE_ENV=production`, so a missing SMS setup fails loudly instead of silently.

## Sessions and route protection

- `src/proxy.ts` refreshes the session cookie on each page. It also sends logged-out visitors of `/admin`, `/teacher` and `/parent` to the right login page.
- Each area's layout and page calls `requireArea()`. This re-checks the role on the server and requires an active profile. Parents and teachers must also have a phone number.
- The database is the final guard. RLS on every table means that even a bug in page code cannot show another family's data.

## Known residual risks

- **Direct calls to Supabase verify.** Someone could call Supabase's verify endpoint directly and skip our 5-attempt limit. Supabase's own per-IP limit (30 per 5 minutes) still applies, and a 6-digit code expires in 5 minutes. Lower `token_verifications` in Supabase if you want a stricter limit.
- **Shared mobile IPs.** Mobile carriers (Jio, Airtel) put many users behind one IP. If real parents get blocked, raise `otp_ip_send_max`.
