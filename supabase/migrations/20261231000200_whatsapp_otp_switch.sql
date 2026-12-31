-- Admin switch for WhatsApp OTP (Admin > Settings > System status).
-- When the WhatsApp credentials are set on the server, this decides whether login codes go
-- on WhatsApp first (with the configured SMS provider as fallback) or by SMS only.
-- SMS_PROVIDER=whatsapp in the environment still forces WhatsApp regardless of this switch.

insert into public.app_settings (key, value, description, is_public, needs_legal_review) values
  ('whatsapp_otp_enabled', 'false', 'Send login OTPs on WhatsApp first (needs the WhatsApp OTP template and keys on the server). SMS stays as the fallback.', false, false)
on conflict (key) do nothing;
