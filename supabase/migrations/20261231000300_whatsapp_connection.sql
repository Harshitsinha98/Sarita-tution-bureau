-- WhatsApp number connected from Admin > Settings > WhatsApp (Meta Embedded Signup through the
-- Codeskate Meta app). One row at most. The business token is AES-256-GCM encrypted by the server.
-- RLS on, no policies => service role only; browsers (anon/authenticated) can never read it.

create table public.whatsapp_connection (
  id smallint primary key default 1 check (id = 1),
  waba_id text not null check (waba_id ~ '^[0-9]{5,30}$'),
  phone_number_id text not null check (phone_number_id ~ '^[0-9]{5,30}$'),
  display_phone text,
  verified_name text,
  token_encrypted text not null,
  onboarding_type text not null check (onboarding_type in ('business_app', 'cloud_api')),
  connected_by uuid references public.profiles (id) on delete set null,
  connected_at timestamptz not null default now()
);

alter table public.whatsapp_connection enable row level security;
revoke all on public.whatsapp_connection from anon, authenticated;

-- Parents' WhatsApp messages to Sarita and the replies (Sarita AI or fixed text). Also dedupes
-- Meta's webhook retries (wa_message_id is unique). Staff can read; only the server writes.
create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  wa_message_id text unique,
  direction text not null check (direction in ('in', 'out')),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  profile_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) <= 4096),
  -- in: what happened to it. out: who wrote it.
  handled text check (char_length(handled) <= 60),
  created_at timestamptz not null default now()
);
create index whatsapp_messages_phone_idx on public.whatsapp_messages (phone, created_at desc);
create index whatsapp_messages_created_idx on public.whatsapp_messages (created_at desc);

alter table public.whatsapp_messages enable row level security;
revoke insert, update, delete on public.whatsapp_messages from anon, authenticated;
create policy whatsapp_messages_select_staff on public.whatsapp_messages
  for select to authenticated using (public.is_staff());

insert into public.app_settings (key, value, description, is_public, needs_legal_review) values
  ('whatsapp_ai_enabled', 'false', 'Sarita AI answers parents'' WhatsApp questions from their own child''s data (classes, homework, fees). Anything it cannot answer becomes an alert for the team.', false, false),
  ('whatsapp_ai_daily_limit', '15', 'Max Sarita AI WhatsApp replies per parent number per day (cost guard).', false, false)
on conflict (key) do nothing;
