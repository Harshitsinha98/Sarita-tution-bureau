-- =============================================================================
-- Teacher onboarding v2: one question per screen, documents first, ₹199 registration fee.
--   draft (filling the form) -> applied (paid, waiting for admin review) -> approved (live)
-- Documents are reviewed one by one by the admin (approve / reject with a note).
-- =============================================================================

-- 1. 'draft' status: the teacher has started the form but not finished or paid.
alter table public.teachers drop constraint teachers_status_check;
alter table public.teachers add constraint teachers_status_check
  check (status in ('draft', 'applied', 'documents_verified', 'interview_or_demo_done', 'approved', 'rejected', 'blocked'));

alter table public.teachers
  add column graduation_status text check (graduation_status in ('completed', 'pursuing')),
  add column submitted_at timestamptz;

-- 2. Document types for the new form, and a per-document review.
alter table public.teacher_documents drop constraint teacher_documents_type_check;
alter table public.teacher_documents add constraint teacher_documents_type_check
  check (type in (
    'government_id', 'qualification_proof', 'photo', 'police_verification', 'other',
    'aadhaar_front', 'aadhaar_back', 'liveness_video',
    'marksheet_10', 'marksheet_12', 'graduation', 'postgrad', 'certificate', 'resume'
  ));

alter table public.teacher_documents
  add column review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected')),
  add column review_note text check (char_length(review_note) <= 300),
  -- liveness_video: {"code": "4821"} (the digits the teacher had to say)
  add column meta jsonb not null default '{}'::jsonb,
  -- liveness videos are deleted 30 days after approval (daily job); the row stays as a record.
  add column delete_after timestamptz,
  add column deleted_at timestamptz;

update public.teacher_documents set review_status = 'approved' where verified_at is not null;

-- 3. Registration fee payments (Razorpay Standard Checkout orders).
create table public.teacher_fee_payments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  amount_paise int not null check (amount_paise > 0),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  status text not null default 'created'
    check (status in ('created', 'paid', 'refund_pending', 'refunded', 'refund_failed')),
  paid_at timestamptz,
  razorpay_refund_id text,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teacher_fee_payments_teacher_idx on public.teacher_fee_payments (teacher_id, created_at desc);
create trigger set_updated_at before update on public.teacher_fee_payments
  for each row execute function public.set_updated_at();

alter table public.teacher_fee_payments enable row level security;
revoke all on public.teacher_fee_payments from anon, authenticated;
grant select on public.teacher_fee_payments to authenticated;
grant all on public.teacher_fee_payments to service_role;
create policy teacher_fee_payments_select_own on public.teacher_fee_payments
  for select to authenticated using (teacher_id = public.current_teacher_id());
create policy teacher_fee_payments_select_staff on public.teacher_fee_payments
  for select to authenticated using (public.is_staff());

-- 4. Fee amount (admin can change it in Settings). Public so the form can show the price.
insert into public.app_settings (key, value, description, is_public, needs_legal_review) values
  ('teacher_registration_fee_paise', '19900', 'One-time teacher registration fee in paise (19900 = ₹199). Refunded if the application is rejected.', true, false)
on conflict (key) do nothing;

-- 5. Bucket: allow the short liveness video (webm/mp4/mov from iPhones) and a slightly larger limit.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
     and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    update storage.buckets
      set file_size_limit = 12582912,
          allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/webm', 'video/mp4', 'video/quicktime']
      where id = 'teacher-docs';
  end if;
end;
$$;

-- 6. Start (or restart after rejection) an application: creates the draft teacher row so
--    documents can be uploaded before the details and the payment.
create or replace function public.start_teacher_application(p_full_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_status text;
  v_teacher_id uuid;
begin
  if v_uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.is_active or v_profile.phone is null then
    raise exception 'A verified phone is required' using errcode = '42501';
  end if;
  if v_profile.role in ('admin', 'ops') then
    raise exception 'Staff accounts cannot apply as teachers' using errcode = '42501';
  end if;
  if v_profile.role = 'parent' and exists (select 1 from public.parents pa where pa.profile_id = v_uid) then
    raise exception 'parent_account' using errcode = '22023';
  end if;
  p_full_name := nullif(btrim(p_full_name), '');
  if p_full_name is null or char_length(p_full_name) > 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  select t.status, t.id into v_status, v_teacher_id from public.teachers t where t.profile_id = v_uid;
  if v_status is not null and v_status not in ('draft', 'rejected') then
    raise exception 'already_applied' using errcode = '22023';
  end if;

  update public.profiles set role = 'teacher', full_name = p_full_name where id = v_uid;
  insert into public.teachers (profile_id, status) values (v_uid, 'draft')
  on conflict (profile_id) do update set status = 'draft', status_reason = null, submitted_at = null
  returning id into v_teacher_id;
  return v_teacher_id;
end;
$$;

revoke execute on function public.start_teacher_application(text) from public, anon;
grant execute on function public.start_teacher_application(text) to authenticated, service_role;

-- 7. Saving the details keeps a draft a draft (it becomes 'applied' after the fee is paid).
--    Same checks as before; only the allowed states and the resulting status change.
create or replace function public.submit_teacher_application(
  p_full_name text,
  p_qualification text,
  p_experience_years int,
  p_subjects text[],
  p_classes text[],
  p_boards text[],
  p_localities text[],
  p_availability jsonb,
  p_rate_expected_paise int,
  p_bank_encrypted text,
  p_bank_last4 text,
  p_references jsonb,
  p_agreement_version text,
  p_ip_hash text default null,
  p_teaches_home boolean default true,
  p_teaches_online boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_teacher_id uuid;
  v_item text;
  v_ref jsonb;
  v_home boolean := coalesce(p_teaches_home, false);
  v_online boolean := coalesce(p_teaches_online, false);
begin
  if v_uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.is_active or v_profile.phone is null then
    raise exception 'A verified phone is required' using errcode = '42501';
  end if;
  if v_profile.role in ('admin', 'ops') then
    raise exception 'Staff accounts cannot apply as teachers' using errcode = '42501';
  end if;
  if v_profile.role = 'parent' and exists (select 1 from public.parents pa where pa.profile_id = v_uid) then
    raise exception 'parent_account' using errcode = '22023';
  end if;

  p_full_name := nullif(btrim(p_full_name), '');
  if p_full_name is null or char_length(p_full_name) > 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if char_length(coalesce(p_qualification, '')) not between 2 and 200 then
    raise exception 'invalid_qualification' using errcode = '22023';
  end if;
  if p_experience_years is null or p_experience_years not between 0 and 60 then
    raise exception 'invalid_experience' using errcode = '22023';
  end if;
  if not (v_home or v_online) then
    raise exception 'invalid_modes' using errcode = '22023';
  end if;
  p_localities := coalesce(p_localities, '{}');
  -- Home tutors need at least one area; online-only tutors may list none.
  if cardinality(p_subjects) not between 1 and 8 or cardinality(p_classes) not between 1 and 12
     or cardinality(p_boards) not between 1 and 5
     or cardinality(p_localities) > 30 or (v_home and cardinality(p_localities) < 1) then
    raise exception 'invalid_lists' using errcode = '22023';
  end if;
  foreach v_item in array p_subjects loop
    if not public.setting_has_code('supported_subjects', v_item) then raise exception 'invalid_lists' using errcode = '22023'; end if;
  end loop;
  foreach v_item in array p_classes loop
    if not public.setting_has_code('supported_classes', v_item) then raise exception 'invalid_lists' using errcode = '22023'; end if;
  end loop;
  foreach v_item in array p_boards loop
    if not public.setting_has_code('supported_boards', v_item) then raise exception 'invalid_lists' using errcode = '22023'; end if;
  end loop;
  foreach v_item in array p_localities loop
    if not exists (select 1 from public.localities l where l.id::text = v_item and l.is_active) then
      raise exception 'invalid_lists' using errcode = '22023';
    end if;
  end loop;
  if jsonb_typeof(p_availability) <> 'object' then
    raise exception 'invalid_availability' using errcode = '22023';
  end if;
  if p_rate_expected_paise is not null and p_rate_expected_paise not between 0 and 10000000 then
    raise exception 'invalid_rate' using errcode = '22023';
  end if;
  if p_bank_encrypted is null or char_length(p_bank_encrypted) > 4000 then
    raise exception 'invalid_bank' using errcode = '22023';
  end if;
  if jsonb_typeof(p_references) <> 'array' or jsonb_array_length(p_references) <> 2 then
    raise exception 'invalid_references' using errcode = '22023';
  end if;
  if p_agreement_version is distinct from
     (select s.value #>> '{}' from public.app_settings s where s.key = 'teacher_agreement_version') then
    raise exception 'agreement_outdated' using errcode = '22023';
  end if;
  if exists (select 1 from public.teachers t where t.profile_id = v_uid and t.status not in ('draft', 'applied', 'rejected')) then
    raise exception 'already_applied' using errcode = '22023';
  end if;

  update public.profiles set role = 'teacher', full_name = p_full_name where id = v_uid;

  insert into public.teachers (
    profile_id, qualification, experience_years, subjects, classes, boards, localities, availability,
    rate_expected_paise, bank_or_upi_encrypted, bank_or_upi_last4, status, agreement_version, agreement_accepted_at,
    teaches_home, teaches_online
  ) values (
    v_uid, btrim(p_qualification), p_experience_years, p_subjects, p_classes, p_boards, p_localities, p_availability,
    p_rate_expected_paise, p_bank_encrypted, nullif(p_bank_last4, ''), 'applied', p_agreement_version, now(),
    v_home, v_online
  )
  on conflict (profile_id) do update set
    qualification = excluded.qualification, experience_years = excluded.experience_years,
    subjects = excluded.subjects, classes = excluded.classes, boards = excluded.boards,
    localities = excluded.localities, availability = excluded.availability,
    rate_expected_paise = excluded.rate_expected_paise, bank_or_upi_encrypted = excluded.bank_or_upi_encrypted,
    bank_or_upi_last4 = excluded.bank_or_upi_last4,
    status = case when public.teachers.status = 'draft' then 'draft' else 'applied' end, status_reason = null,
    agreement_version = excluded.agreement_version, agreement_accepted_at = now(),
    teaches_home = excluded.teaches_home, teaches_online = excluded.teaches_online,
    backup_online = public.teachers.backup_online and excluded.teaches_online
  returning id into v_teacher_id;

  delete from public.teacher_references where teacher_id = v_teacher_id and called_at is null;
  for v_ref in select * from jsonb_array_elements(p_references) loop
    if char_length(coalesce(v_ref ->> 'name', '')) not between 1 and 120
       or coalesce(v_ref ->> 'phone', '') !~ '^\+91[6-9][0-9]{9}$' or (v_ref ->> 'phone') = v_profile.phone then
      raise exception 'invalid_references' using errcode = '22023';
    end if;
    insert into public.teacher_references (teacher_id, name, phone) values (v_teacher_id, v_ref ->> 'name', v_ref ->> 'phone');
  end loop;

  insert into public.consents (profile_id, document, version, ip_hash)
  values (v_uid, 'teacher_agreement', p_agreement_version, p_ip_hash);

  return v_teacher_id;
end;
$$;
