-- =============================================================================
-- Sarita Tuition Bureau: core schema (PROJECT_SPEC.md Section 8)
--   * Money is always integer paise.
--   * Timestamps are timestamptz (stored UTC, shown in Asia/Kolkata).
--   * Statuses are text + CHECK constraints (easier to evolve than enums).
--   * Every table has id uuid, created_at, updated_at.
-- RLS policies live in the next migration.
-- =============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reference data and settings
-- -----------------------------------------------------------------------------

create table public.app_settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  value jsonb not null,
  description text,
  -- Public settings (e.g. classes, boards) may be read by the landing page without login.
  is_public boolean not null default false,
  -- [CONFIRM WITH CA/LAWYER] items are flagged so the admin UI can label them.
  needs_legal_review boolean not null default false,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.localities (
  id uuid primary key default gen_random_uuid(),
  name_en text not null unique,
  name_hi text not null,
  pincode text check (pincode ~ '^[1-9][0-9]{5}$'),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.topics_catalog (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  class text not null,
  board text,
  name_hi text not null,
  name_en text not null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (subject, class, board, name_en)
);
create index topics_catalog_subject_class_idx on public.topics_catalog (subject, class);

-- -----------------------------------------------------------------------------
-- People
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'parent' check (role in ('admin', 'ops', 'teacher', 'parent')),
  full_name text check (char_length(full_name) <= 120),
  phone text unique check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (char_length(email) <= 254),
  language text not null default 'hi' check (language in ('hi', 'en')),
  whatsapp_opt_in boolean not null default false,
  whatsapp_opt_in_at timestamptz,
  consent_version text,
  consent_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);

-- History of every consent / agreement acceptance (text version + timestamp).
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  document text not null check (document in ('parent_consent', 'terms', 'privacy', 'teacher_agreement', 'whatsapp_opt_in')),
  version text not null,
  accepted_at timestamptz not null default now(),
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index consents_profile_idx on public.consents (profile_id);

create table public.parents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles (id) on delete cascade,
  locality_id uuid references public.localities (id),
  locality text check (char_length(locality) <= 120),
  pincode text check (pincode ~ '^[1-9][0-9]{5}$'),
  -- Restricted: never readable by teachers through RLS. Released per assignment later (M6).
  address text check (char_length(address) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Children's data is minimised: first name, class, board. School is optional.
create table public.students (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parents (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 60),
  class text not null check (char_length(class) <= 20),
  board text not null check (char_length(board) <= 40),
  school_optional text check (char_length(school_optional) <= 120),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_parent_idx on public.students (parent_id);

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles (id) on delete cascade,
  photo_path text,
  qualification text check (char_length(qualification) <= 200),
  experience_years int check (experience_years between 0 and 60),
  subjects text[] not null default '{}',
  classes text[] not null default '{}',
  boards text[] not null default '{}',
  localities text[] not null default '{}',
  availability jsonb not null default '{}'::jsonb,
  rate_expected_paise int check (rate_expected_paise >= 0),
  -- AES-256-GCM ciphertext produced by the server (key in env). Plaintext is never stored.
  bank_or_upi_encrypted text,
  bank_or_upi_last4 text check (bank_or_upi_last4 ~ '^[0-9A-Za-z]{0,4}$'),
  status text not null default 'applied'
    check (status in ('applied', 'documents_verified', 'interview_or_demo_done', 'approved', 'rejected', 'blocked')),
  status_reason text,
  verification_checklist jsonb not null default '{}'::jsonb,
  police_verified boolean not null default false,
  rating_avg numeric(3, 2) check (rating_avg between 0 and 5),
  rating_count int not null default 0 check (rating_count >= 0),
  new_teacher_weekly_payout boolean not null default true,
  agreement_version text,
  agreement_accepted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teachers_status_idx on public.teachers (status);
create index teachers_subjects_idx on public.teachers using gin (subjects);
create index teachers_classes_idx on public.teachers using gin (classes);
create index teachers_localities_idx on public.teachers using gin (localities);

create table public.teacher_documents (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  type text not null check (type in ('government_id', 'qualification_proof', 'photo', 'police_verification', 'other')),
  storage_path text not null,           -- private bucket; served only via short-lived signed URLs
  id_last4 text check (id_last4 ~ '^[0-9A-Za-z]{0,4}$'),
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teacher_documents_teacher_idx on public.teacher_documents (teacher_id);

create table public.teacher_references (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  name text not null check (char_length(name) <= 120),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  called_by uuid references public.profiles (id) on delete set null,
  called_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teacher_references_teacher_idx on public.teacher_references (teacher_id);

-- -----------------------------------------------------------------------------
-- Request -> offer -> demo -> assignment
-- -----------------------------------------------------------------------------

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parents (id) on delete cascade,
  student_id uuid references public.students (id) on delete set null,
  subjects text[] not null default '{}',
  preferred_slots jsonb not null default '[]'::jsonb,
  budget_band text,
  locality_id uuid references public.localities (id),
  locality text,
  utm jsonb not null default '{}'::jsonb,
  status text not null default 'new'
    check (status in ('new', 'matched', 'demo_scheduled', 'demo_done', 'paid', 'active', 'at_risk', 'churned', 'cancelled')),
  assigned_admin uuid references public.profiles (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index requests_status_idx on public.requests (status, created_at desc);
create index requests_parent_idx on public.requests (parent_id);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  status text not null default 'sent' check (status in ('sent', 'accepted', 'declined', 'expired')),
  decline_reason text,
  match_score numeric(6, 2),
  match_reasons jsonb not null default '[]'::jsonb,
  sent_by uuid references public.profiles (id) on delete set null,
  sent_at timestamptz not null default now(),
  responded_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One live offer per teacher per request.
create unique index offers_live_unique on public.offers (request_id, teacher_id) where status in ('sent', 'accepted');
create index offers_teacher_idx on public.offers (teacher_id, status);

create table public.demos (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  scheduled_at timestamptz not null,
  outcome text not null default 'pending' check (outcome in ('pending', 'liked', 'not_liked', 'no_show')),
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index demos_scheduled_idx on public.demos (scheduled_at);
create index demos_teacher_idx on public.demos (teacher_id);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  request_id uuid references public.requests (id) on delete set null,
  subjects text[] not null default '{}',
  schedule jsonb not null default '[]'::jsonb,
  fee_paise_per_cycle int not null check (fee_paise_per_cycle > 0),
  sessions_per_cycle int not null check (sessions_per_cycle between 1 and 62),
  commission_pct numeric(5, 2) not null check (commission_pct between 0 and 100),
  status text not null default 'pending_payment' check (status in ('pending_payment', 'active', 'paused', 'ended')),
  started_at timestamptz,
  guarantee_ends_at timestamptz,
  ended_at timestamptz,
  end_reason text,
  address_released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assignments_teacher_idx on public.assignments (teacher_id, status);
create index assignments_student_idx on public.assignments (student_id);

-- -----------------------------------------------------------------------------
-- Money
-- -----------------------------------------------------------------------------

create table public.billing_cycles (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete restrict,
  cycle_no int not null check (cycle_no > 0),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  sessions_planned int not null check (sessions_planned > 0),
  amount_paise int not null check (amount_paise >= 0),
  credit_applied_paise int not null default 0 check (credit_applied_paise >= 0),
  tax_paise int not null default 0 check (tax_paise >= 0),   -- [CONFIRM WITH CA/LAWYER]
  status text not null default 'due' check (status in ('due', 'paid', 'overdue', 'refunded', 'partially_refunded')),
  due_date date,
  razorpay_link_id text unique,
  razorpay_link_url text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, cycle_no)
);
create index billing_cycles_status_idx on public.billing_cycles (status, period_end);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  billing_cycle_id uuid not null references public.billing_cycles (id) on delete restrict,
  razorpay_payment_id text not null unique,
  razorpay_order_id text,
  amount_paise int not null check (amount_paise >= 0),
  method text,
  status text not null check (status in ('created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded')),
  raw_payload jsonb not null default '{}'::jsonb,
  captured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_cycle_idx on public.payments (billing_cycle_id);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id) on delete restrict,
  amount_paise int not null check (amount_paise > 0),
  reason_code text not null,
  notes text,
  requested_by uuid references public.profiles (id) on delete set null,
  razorpay_refund_id text unique,
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index refunds_payment_idx on public.refunds (payment_id);

-- -----------------------------------------------------------------------------
-- Classes and progress
-- -----------------------------------------------------------------------------

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  billing_cycle_id uuid references public.billing_cycles (id) on delete set null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'held', 'teacher_absent', 'student_absent', 'cancelled', 'rescheduled')),
  teacher_marked_at timestamptz,
  arrival_at timestamptz,
  is_late boolean not null default false,
  topic_ids uuid[] not null default '{}',
  topic_text text check (char_length(topic_text) <= 500),
  homework_given boolean,
  homework_text text check (char_length(homework_text) <= 500),
  cancellation_notice_hours numeric(6, 2),
  parent_confirmation text not null default 'pending'
    check (parent_confirmation in ('pending', 'confirmed', 'disputed', 'auto_confirmed')),
  parent_confirmed_at timestamptz,
  dispute_reason text,
  payout_eligible boolean not null default false,
  client_mark_id uuid unique,             -- idempotency key from the teacher's offline queue
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scheduled_end > scheduled_start),
  unique (assignment_id, scheduled_start) -- makes generate_sessions safe to re-run
);
create index sessions_scheduled_idx on public.sessions (scheduled_start);
create index sessions_status_idx on public.sessions (status, scheduled_start);
create index sessions_confirmation_idx on public.sessions (parent_confirmation) where parent_confirmation = 'pending';

-- Credits: value of teacher-missed sessions carried to the parent's next cycle (or refunded).
create table public.credits (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete restrict,
  amount_paise int not null check (amount_paise > 0),
  reason text not null check (reason in ('teacher_absent', 'goodwill', 'adjustment')),
  source_session_id uuid unique references public.sessions (id) on delete set null,
  applied_to_cycle_id uuid references public.billing_cycles (id) on delete set null,
  applied_at timestamptz,
  refunded boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index credits_assignment_idx on public.credits (assignment_id);

create table public.homework (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.sessions (id) on delete cascade,
  due_date date,
  completion text not null default 'unmarked' check (completion in ('done', 'partial', 'not_done', 'unmarked')),
  marked_at timestamptz,
  marked_in_session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  type text not null check (type in ('baseline', 'monthly', 'adhoc')),
  subject text not null,
  score numeric(7, 2) not null check (score >= 0),
  max_score numeric(7, 2) not null check (max_score > 0),
  taken_on date not null default current_date,
  notes text,
  entered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (score <= max_score)
);
create index assessments_assignment_idx on public.assessments (assignment_id, taken_on);

create table public.monthly_reports (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  metrics jsonb not null default '{}'::jsonb,
  teacher_remark text,
  parent_action text,
  next_plan text,
  image_path text,
  pdf_path text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, period_start)
);

-- -----------------------------------------------------------------------------
-- Operations
-- -----------------------------------------------------------------------------

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type ~ '^[a-z_]+$'),
  assignment_id uuid references public.assignments (id) on delete cascade,
  teacher_id uuid references public.teachers (id) on delete cascade,
  session_id uuid references public.sessions (id) on delete cascade,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high')),
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  due_by timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  notes text,
  dedupe_key text unique,                -- jobs re-run safely without duplicate alerts
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index alerts_status_idx on public.alerts (status, created_at desc);

create table public.replacements (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  reason_code text not null,
  outcome text check (outcome in ('new_teacher', 'refund')),
  status text not null default 'open' check (status in ('open', 'resolved')),
  requested_by uuid references public.profiles (id) on delete set null,
  handled_by uuid references public.profiles (id) on delete set null,
  new_assignment_id uuid references public.assignments (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  period_start date not null,
  rating int not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  submitted_by uuid references public.profiles (id) on delete set null,
  response_due_at timestamptz,
  responded_at timestamptz,
  responded_by uuid references public.profiles (id) on delete set null,
  response_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, period_start)
);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  cycle_ref text not null,
  billing_cycle_id uuid references public.billing_cycles (id) on delete set null,
  period_start date,
  period_end date,
  sessions_count int not null default 0 check (sessions_count >= 0),
  gross_paise int not null check (gross_paise >= 0),
  commission_paise int not null check (commission_paise >= 0),
  net_paise int not null check (net_paise >= 0),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  utr text,
  paid_at timestamptz,
  paid_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id, cycle_ref),
  check (net_paise = gross_paise - commission_paise),
  check (status <> 'paid' or (utr is not null and paid_at is not null))
);
create index payouts_status_idx on public.payouts (status);

create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  recipient_phone text check (recipient_phone ~ '^\+[1-9][0-9]{7,14}$'),
  channel text not null check (channel in ('whatsapp', 'sms', 'manual_whatsapp')),
  template text not null,
  language text check (language in ('hi', 'en')),
  variables jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'manual_pending', 'manual_sent', 'skipped_opt_out')),
  provider_message_id text unique,
  error text,
  attempts int not null default 0,
  next_attempt_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  related_type text,
  related_id uuid,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notification_log_status_idx on public.notification_log (status, next_attempt_at);

-- Append-only: who viewed or changed documents, payments, payouts, settings.
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id);
create index audit_log_created_idx on public.audit_log (created_at desc);

-- OTP / login rate-limit events. Identifiers are keyed HMAC hashes, never raw phones or IPs.
create table public.otp_attempts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('send', 'hook_send', 'verify', 'admin_login')),
  subject_hash text,
  ip_hash text,
  success boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index otp_attempts_subject_idx on public.otp_attempts (kind, subject_hash, created_at);
create index otp_attempts_ip_idx on public.otp_attempts (kind, ip_hash, created_at);

-- Webhook idempotency (Razorpay, WhatsApp): each provider event is processed once.
create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('razorpay', 'whatsapp')),
  event_id text not null,
  event_type text,
  payload jsonb not null,
  processed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- "Delete my data" requests (handled by admin; [CONFIRM WITH CA/LAWYER] retention rules).
create table public.data_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'rejected')),
  reason text check (char_length(reason) <= 1000),
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers for every table in this migration
do $$
declare
  t record;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at' and tb.table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t.table_name
    );
  end loop;
end;
$$;
