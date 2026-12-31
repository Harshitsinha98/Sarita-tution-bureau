-- WhatsApp OTP: remember which channel the user asked for on each OTP send.
-- /api/auth/otp/send writes it on its own `send` row; the Send SMS hook reads the latest one for
-- the same phone hash, because Supabase does not pass a channel to the hook.
-- The table keeps its existing protection: RLS on, no policies, so only the service role can use it.

alter table public.otp_attempts
  add column channel text check (channel in ('whatsapp', 'sms'));
