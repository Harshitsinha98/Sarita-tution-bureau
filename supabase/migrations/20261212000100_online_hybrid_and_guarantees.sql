-- =============================================================================
-- v1.1 (12 Dec 2026), agreed with the founder (see PROJECT_SPEC.md Section 18):
--   * Online and hybrid classes next to home tuition. A request asks for home, online or
--     either; an assignment is home, online or hybrid; each session is home or online.
--     Online sessions open through /join, which records when the teacher and parent joined.
--   * "No class is missed": staff can hand one session to a backup online teacher.
--     That session is then paid to the substitute.
--   * Sarita neutral tests (entered by staff) and the result guarantee credit.
--   * Replacement is free at any time; a refund can be asked only inside guarantee_days.
--   * Classes 11-12 online only, classes 1-5 home only (editable in app_settings).
--   * The student login is removed (spec: students have no login in v1).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Student login removed
-- -----------------------------------------------------------------------------

drop table if exists public.student_pins;
alter table public.homework drop column if exists student_done_at;

-- -----------------------------------------------------------------------------
-- 2. New columns
-- -----------------------------------------------------------------------------

alter table public.requests
  add column mode text not null default 'home' check (mode in ('home', 'online', 'either'));

alter table public.teachers
  add column teaches_home boolean not null default true,
  add column teaches_online boolean not null default false,
  add column backup_online boolean not null default false,
  add constraint teachers_teaches_something check (teaches_home or teaches_online),
  add constraint teachers_backup_needs_online check (not backup_online or teaches_online);

-- Meeting links must be plain https URLs (Google Meet, Zoom, ...). They are never shown in
-- the UI: teachers and parents open them through /join so the join time is recorded.
create or replace function public.valid_meeting_url(p text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is null or (char_length(p) <= 500 and p ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]<>"]*)?$')
$$;

alter table public.assignments
  add column mode text not null default 'home' check (mode in ('home', 'online', 'hybrid')),
  add column meeting_url text check (public.valid_meeting_url(meeting_url)),
  add constraint assignments_online_needs_link check (mode = 'home' or meeting_url is not null);

alter table public.sessions
  add column mode text not null default 'home' check (mode in ('home', 'online')),
  add column meeting_url text check (public.valid_meeting_url(meeting_url)),
  add column substitute_teacher_id uuid references public.teachers (id) on delete set null,
  add column teacher_joined_at timestamptz,
  add column parent_joined_at timestamptz;
create index sessions_substitute_idx on public.sessions (substitute_teacher_id) where substitute_teacher_id is not null;

-- Who entered a test: the teacher, or Sarita staff (the neutral test the guarantee relies on).
alter table public.assessments
  add column source text not null default 'teacher' check (source in ('teacher', 'sarita'));

alter table public.credits drop constraint credits_reason_check;
alter table public.credits add constraint credits_reason_check
  check (reason in ('teacher_absent', 'goodwill', 'adjustment', 'result_guarantee'));
alter table public.credits add column dedupe_key text unique;

-- -----------------------------------------------------------------------------
-- 3. Settings
-- -----------------------------------------------------------------------------

-- Each class lists the modes it can be taught in.
update public.app_settings set value = '[
    {"code":"1","hi":"कक्षा 1","en":"Class 1","modes":["home"]},
    {"code":"2","hi":"कक्षा 2","en":"Class 2","modes":["home"]},
    {"code":"3","hi":"कक्षा 3","en":"Class 3","modes":["home"]},
    {"code":"4","hi":"कक्षा 4","en":"Class 4","modes":["home"]},
    {"code":"5","hi":"कक्षा 5","en":"Class 5","modes":["home"]},
    {"code":"6","hi":"कक्षा 6","en":"Class 6","modes":["home","online"]},
    {"code":"7","hi":"कक्षा 7","en":"Class 7","modes":["home","online"]},
    {"code":"8","hi":"कक्षा 8","en":"Class 8","modes":["home","online"]},
    {"code":"9","hi":"कक्षा 9","en":"Class 9","modes":["home","online"]},
    {"code":"10","hi":"कक्षा 10","en":"Class 10","modes":["home","online"]},
    {"code":"11","hi":"कक्षा 11","en":"Class 11","modes":["online"]},
    {"code":"12","hi":"कक्षा 12","en":"Class 12","modes":["online"]}
  ]'::jsonb,
  description = 'Classes offered (code + labels + allowed modes: home, online).'
where key = 'supported_classes';

-- Senior-secondary science subjects (class 11-12 online).
update public.app_settings s set value = s.value || x.extra
from (
  select coalesce(jsonb_agg(e), '[]'::jsonb) as extra
  from jsonb_array_elements('[
      {"code":"physics","hi":"भौतिकी","en":"Physics"},
      {"code":"chemistry","hi":"रसायन","en":"Chemistry"},
      {"code":"biology","hi":"जीव विज्ञान","en":"Biology"}
    ]'::jsonb) e
  where not exists (
    select 1 from public.app_settings s2, jsonb_array_elements(s2.value) v
    where s2.key = 'supported_subjects' and v ->> 'code' = e ->> 'code'
  )
) x
where s.key = 'supported_subjects';

insert into public.app_settings (key, value, description, is_public, needs_legal_review) values
  ('online_fee_discount_pct', '20', 'Suggested discount for online fees compared with home tuition (%). Used as the default in the enrollment form.', false, false),
  ('replacement_free_anytime', 'true', 'Parents can ask for a free teacher replacement at any time.', true, false),
  ('result_guarantee_months', '3', '[CONFIRM WITH CA/LAWYER] Months after which the result guarantee is checked.', true, true),
  ('result_guarantee_min_improvement_pts', '10', '[CONFIRM WITH CA/LAWYER] Minimum improvement (percentage points) between the first and the latest Sarita test. Below this, the commission of the latest paid month is credited back.', true, true),
  ('join_window_before_min', '15', 'Online class link opens this many minutes before the start.', false, false),
  ('backup_teacher_enabled', 'true', 'Offer a backup online teacher when a teacher cannot come.', true, false)
on conflict (key) do nothing;

-- Transparency: parents and the landing page see the default split (teacher 85% / Sarita 15%).
update public.app_settings set is_public = true where key = 'commission_pct';

-- Modes allowed for a class code (both when the setting has no "modes" list).
create or replace function public.class_modes(p_class text)
returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select array(select jsonb_array_elements_text(item -> 'modes'))
     from public.app_settings s, jsonb_array_elements(s.value) item
     where s.key = 'supported_classes' and item ->> 'code' = p_class and jsonb_typeof(item -> 'modes') = 'array'
     limit 1),
    array['home', 'online']
  )
$$;
revoke execute on function public.class_modes(text) from public, anon, authenticated;
grant execute on function public.class_modes(text) to service_role;

-- -----------------------------------------------------------------------------
-- 4. Request form with mode
-- -----------------------------------------------------------------------------

drop function public.submit_tuition_request(text, text, text, text, text[], uuid, text, text[], text, text, boolean, jsonb, text);

create or replace function public.submit_tuition_request(
  p_parent_name text,
  p_child_name text,
  p_class text,
  p_board text,
  p_subjects text[],
  p_locality_id uuid,
  p_locality_text text,
  p_preferred_slots text[],
  p_budget_band text,
  p_consent_version text,
  p_whatsapp_opt_in boolean,
  p_utm jsonb,
  p_ip_hash text default null,
  p_mode text default 'home'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_parent_id uuid;
  v_student_id uuid;
  v_request_id uuid;
  v_locality_name text;
  v_modes text[];
  v_subject text;
  v_slot text;
  v_recent int;
begin
  if v_uid is null then
    raise exception 'Not logged in' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.is_active or v_profile.role <> 'parent' or v_profile.phone is null then
    raise exception 'Only parents with a verified phone can submit a request' using errcode = '42501';
  end if;

  p_parent_name := nullif(btrim(p_parent_name), '');
  p_child_name := btrim(coalesce(p_child_name, ''));
  if p_parent_name is null or char_length(p_parent_name) > 80 then
    raise exception 'invalid_parent_name' using errcode = '22023';
  end if;
  if char_length(p_child_name) not between 1 and 60 then
    raise exception 'invalid_child_name' using errcode = '22023';
  end if;
  if not public.setting_has_code('supported_classes', p_class) then
    raise exception 'invalid_class' using errcode = '22023';
  end if;
  if not public.setting_has_code('supported_boards', p_board) then
    raise exception 'invalid_board' using errcode = '22023';
  end if;
  if p_subjects is null or cardinality(p_subjects) not between 1 and 8 then
    raise exception 'invalid_subjects' using errcode = '22023';
  end if;
  foreach v_subject in array p_subjects loop
    if not public.setting_has_code('supported_subjects', v_subject) then
      raise exception 'invalid_subjects' using errcode = '22023';
    end if;
  end loop;
  if p_preferred_slots is null or cardinality(p_preferred_slots) not between 1 and 4 then
    raise exception 'invalid_slots' using errcode = '22023';
  end if;
  foreach v_slot in array p_preferred_slots loop
    if v_slot not in ('morning', 'afternoon', 'evening', 'night') then
      raise exception 'invalid_slots' using errcode = '22023';
    end if;
  end loop;
  if not public.setting_has_code('budget_bands', p_budget_band) then
    raise exception 'invalid_budget' using errcode = '22023';
  end if;
  if p_consent_version is distinct from
     (select s.value #>> '{}' from public.app_settings s where s.key = 'consent_version') then
    raise exception 'consent_outdated' using errcode = '22023';
  end if;

  -- Mode must be allowed for the class (e.g. class 1-5 home only, 11-12 online only).
  v_modes := public.class_modes(p_class);
  if p_mode is null or p_mode not in ('home', 'online', 'either')
     or (p_mode = 'home' and not 'home' = any (v_modes))
     or (p_mode = 'online' and not 'online' = any (v_modes))
     or (p_mode = 'either' and not ('home' = any (v_modes) and 'online' = any (v_modes))) then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;

  -- A home visit needs the area; an online-only request does not.
  if p_locality_id is not null then
    select l.name_en into v_locality_name from public.localities l where l.id = p_locality_id and l.is_active;
    if v_locality_name is null then
      raise exception 'invalid_locality' using errcode = '22023';
    end if;
  elsif p_mode <> 'online' then
    raise exception 'invalid_locality' using errcode = '22023';
  end if;
  p_locality_text := nullif(left(btrim(coalesce(p_locality_text, '')), 120), '');

  select count(*) into v_recent
  from public.requests r join public.parents pa on pa.id = r.parent_id
  where pa.profile_id = v_uid and r.created_at > now() - interval '1 day';
  if v_recent >= 5 then
    raise exception 'too_many_requests' using errcode = '22023';
  end if;

  update public.profiles
  set full_name = coalesce(full_name, p_parent_name),
      consent_version = p_consent_version,
      consent_at = now(),
      whatsapp_opt_in = coalesce(p_whatsapp_opt_in, false),
      whatsapp_opt_in_at = case when p_whatsapp_opt_in then now() else whatsapp_opt_in_at end
  where id = v_uid;

  insert into public.consents (profile_id, document, version, ip_hash)
  values (v_uid, 'parent_consent', p_consent_version, p_ip_hash);
  if p_whatsapp_opt_in then
    insert into public.consents (profile_id, document, version, ip_hash)
    values (v_uid, 'whatsapp_opt_in', p_consent_version, p_ip_hash);
  end if;

  insert into public.parents (profile_id, locality_id, locality)
  values (v_uid, p_locality_id, coalesce(p_locality_text, v_locality_name))
  on conflict (profile_id) do update
    set locality_id = coalesce(excluded.locality_id, public.parents.locality_id),
        locality = coalesce(excluded.locality, public.parents.locality)
  returning id into v_parent_id;

  select s.id into v_student_id
  from public.students s
  where s.parent_id = v_parent_id and lower(s.first_name) = lower(p_child_name)
  limit 1;
  if v_student_id is null then
    insert into public.students (parent_id, first_name, class, board)
    values (v_parent_id, p_child_name, p_class, p_board)
    returning id into v_student_id;
  else
    update public.students set class = p_class, board = p_board where id = v_student_id;
  end if;

  insert into public.requests (parent_id, student_id, subjects, preferred_slots, budget_band, locality_id, locality, utm, mode)
  values (
    v_parent_id, v_student_id, p_subjects, to_jsonb(p_preferred_slots), p_budget_band,
    p_locality_id, coalesce(p_locality_text, v_locality_name),
    coalesce(p_utm, '{}'::jsonb), p_mode
  )
  returning id into v_request_id;

  insert into public.request_events (request_id, actor_id, kind, to_status)
  values (v_request_id, v_uid, 'created', 'new');

  return v_request_id;
end;
$$;

revoke execute on function public.submit_tuition_request(text, text, text, text, text[], uuid, text, text[], text, text, boolean, jsonb, text, text)
  from public, anon;
grant execute on function public.submit_tuition_request(text, text, text, text, text[], uuid, text, text[], text, text, boolean, jsonb, text, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Teacher application with home / online
-- -----------------------------------------------------------------------------

drop function public.submit_teacher_application(text, text, int, text[], text[], text[], text[], jsonb, int, text, text, jsonb, text, text);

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
  if exists (select 1 from public.teachers t where t.profile_id = v_uid and t.status not in ('applied', 'rejected')) then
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
    bank_or_upi_last4 = excluded.bank_or_upi_last4, status = 'applied', status_reason = null,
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

revoke execute on function public.submit_teacher_application(text, text, int, text[], text[], text[], text[], jsonb, int, text, text, jsonb, text, text, boolean, boolean)
  from public, anon;
grant execute on function public.submit_teacher_application(text, text, int, text[], text[], text[], text[], jsonb, int, text, text, jsonb, text, text, boolean, boolean)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. Enrollment with mode and meeting link
-- -----------------------------------------------------------------------------

drop function public.staff_create_enrollment(uuid, uuid, int, int, numeric, jsonb, date, jsonb);

create or replace function public.staff_create_enrollment(
  p_request_id uuid,
  p_teacher_id uuid,
  p_fee_paise int,
  p_sessions int,
  p_commission_pct numeric,
  p_schedule jsonb,
  p_start_date date,
  p_baseline jsonb default '[]'::jsonb,
  p_mode text default 'home',
  p_meeting_url text default null
)
returns table (assignment_id uuid, billing_cycle_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.requests%rowtype;
  v_teacher public.teachers%rowtype;
  v_assignment uuid;
  v_cycle uuid;
  v_item jsonb;
  v_url text := nullif(btrim(coalesce(p_meeting_url, '')), '');
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_req from public.requests where id = p_request_id for update;
  if not found or v_req.student_id is null then
    raise exception 'request_not_found' using errcode = '22023';
  end if;
  select * into v_teacher from public.teachers t where t.id = p_teacher_id and t.status = 'approved';
  if not found then
    raise exception 'teacher_not_approved' using errcode = '22023';
  end if;
  if exists (select 1 from public.assignments a where a.request_id = p_request_id and a.status <> 'ended') then
    raise exception 'already_enrolled' using errcode = '22023';
  end if;
  if p_fee_paise is null or p_fee_paise < 10000 or p_fee_paise > 10000000 then
    raise exception 'invalid_fee' using errcode = '22023';
  end if;
  if not public.valid_schedule(p_schedule) then
    raise exception 'invalid_schedule' using errcode = '22023';
  end if;
  if p_mode is null or p_mode not in ('home', 'online', 'hybrid') then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  if (p_mode in ('online', 'hybrid') and (v_url is null or not v_teacher.teaches_online))
     or (p_mode in ('home', 'hybrid') and not v_teacher.teaches_home) then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  if not public.valid_meeting_url(v_url) then
    raise exception 'invalid_meeting_url' using errcode = '22023';
  end if;

  insert into public.assignments (student_id, teacher_id, request_id, subjects, schedule, fee_paise_per_cycle, sessions_per_cycle,
                                  commission_pct, status, started_at, mode, meeting_url)
  values (v_req.student_id, p_teacher_id, p_request_id, v_req.subjects, p_schedule, p_fee_paise, p_sessions, p_commission_pct,
          'pending_payment', (p_start_date::timestamp at time zone 'Asia/Kolkata'), p_mode, v_url)
  returning id into v_assignment;

  for v_item in select * from jsonb_array_elements(coalesce(p_baseline, '[]'::jsonb)) loop
    insert into public.assessments (assignment_id, type, subject, score, max_score, taken_on, entered_by)
    values (v_assignment, 'baseline', v_item ->> 'subject', (v_item ->> 'score')::numeric, (v_item ->> 'max')::numeric,
            (now() at time zone 'Asia/Kolkata')::date, (select auth.uid()));
  end loop;

  v_cycle := public.create_next_cycle(v_assignment);
  return query select v_assignment, v_cycle;
end;
$$;
revoke execute on function public.staff_create_enrollment(uuid, uuid, int, int, numeric, jsonb, date, jsonb, text, text) from public, anon;
grant execute on function public.staff_create_enrollment(uuid, uuid, int, int, numeric, jsonb, date, jsonb, text, text) to authenticated, service_role;

-- Staff can change the mode or link of a running assignment (future sessions follow).
create or replace function public.staff_update_assignment_mode(p_assignment_id uuid, p_mode text, p_meeting_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assignments%rowtype;
  v_t public.teachers%rowtype;
  v_url text := nullif(btrim(coalesce(p_meeting_url, '')), '');
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_a from public.assignments where id = p_assignment_id for update;
  if not found or v_a.status = 'ended' then
    raise exception 'assignment_not_found' using errcode = '22023';
  end if;
  select * into v_t from public.teachers where id = v_a.teacher_id;
  if p_mode not in ('home', 'online', 'hybrid')
     or (p_mode in ('online', 'hybrid') and (v_url is null or not v_t.teaches_online))
     or (p_mode in ('home', 'hybrid') and not v_t.teaches_home) then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  if not public.valid_meeting_url(v_url) then
    raise exception 'invalid_meeting_url' using errcode = '22023';
  end if;
  update public.assignments set mode = p_mode, meeting_url = v_url where id = p_assignment_id;
  -- Future, untouched sessions follow the new default mode (hybrid keeps home as the default).
  update public.sessions set mode = case when p_mode = 'online' then 'online' else 'home' end
  where assignment_id = p_assignment_id and status = 'scheduled' and scheduled_start > now()
    and substitute_teacher_id is null and meeting_url is null;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'assignment_mode_changed', 'assignment', p_assignment_id, jsonb_build_object('mode', p_mode));
end;
$$;
revoke execute on function public.staff_update_assignment_mode(uuid, text, text) from public, anon;
grant execute on function public.staff_update_assignment_mode(uuid, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Sessions: generation, who teaches a session, check-in, marking
-- -----------------------------------------------------------------------------

create or replace function public.generate_sessions(p_days int default 14)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if not (coalesce(public.is_staff(), false) or public.is_service_role()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  with days as (
    select (((now() at time zone 'Asia/Kolkata')::date) + g)::date as d
    from generate_series(0, greatest(1, least(p_days, 60))) g
  ),
  slots as (
    select a.id as assignment_id, a.mode, d.d,
      ((d.d + (e ->> 'start')::time) at time zone 'Asia/Kolkata') as starts,
      (e ->> 'minutes')::int as minutes
    from public.assignments a
    cross join lateral jsonb_array_elements(a.schedule) e
    join days d on extract(isodow from d.d)::int = (e ->> 'weekday')::int
    where a.status = 'active'
      and d.d >= coalesce((a.started_at at time zone 'Asia/Kolkata')::date, d.d)
  ),
  inserted as (
    insert into public.sessions (assignment_id, billing_cycle_id, scheduled_start, scheduled_end, mode)
    select s.assignment_id,
      (select bc.id from public.billing_cycles bc
       where bc.assignment_id = s.assignment_id and s.d between bc.period_start and bc.period_end
       order by bc.cycle_no desc limit 1),
      s.starts, s.starts + make_interval(mins => s.minutes),
      case when s.mode = 'online' then 'online' else 'home' end
    from slots s
    where s.starts > now() - interval '1 day'
    on conflict (assignment_id, scheduled_start) do nothing
    returning 1
  )
  select count(*) into v_count from inserted;
  return v_count;
end;
$$;

-- The teacher who teaches a session: the substitute if one is set, otherwise the assigned teacher.
create or replace function public.session_teacher_id(p_session_id uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(se.substitute_teacher_id, a.teacher_id)
  from public.sessions se join public.assignments a on a.id = se.assignment_id
  where se.id = p_session_id
$$;

create or replace function public.teacher_teaches_session(p_session_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.session_teacher_id(p_session_id) = public.current_teacher_id(), false)
$$;

-- A substitute can read the session they cover.
create policy sessions_select_substitute on public.sessions
  for select to authenticated using (substitute_teacher_id = public.current_teacher_id());

create or replace function public.teacher_check_in(p_session_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
begin
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found or not public.teacher_teaches_session(p_session_id) then
    raise exception 'session_not_found' using errcode = '22023';
  end if;
  if v_s.arrival_at is not null then return v_s.arrival_at; end if;
  if v_s.status <> 'scheduled' or now() < v_s.scheduled_start - interval '2 hours' or now() > v_s.scheduled_end + interval '12 hours' then
    raise exception 'not_markable' using errcode = '22023';
  end if;
  update public.sessions
  set arrival_at = now(),
      is_late = now() > v_s.scheduled_start + make_interval(mins => public.setting_int('late_threshold_min', 10))
  where id = p_session_id;
  return now();
end;
$$;

create or replace function public.teacher_mark_session(
  p_session_id uuid,
  p_held boolean,
  p_topic_ids uuid[],
  p_topic_text text,
  p_homework_given boolean,
  p_homework_text text,
  p_prev_homework text,
  p_client_mark_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
  v_late_min int := public.setting_int('late_threshold_min', 10);
  v_prev uuid;
begin
  if p_client_mark_id is not null and exists (select 1 from public.sessions where client_mark_id = p_client_mark_id) then
    return 'duplicate';
  end if;
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found or not public.teacher_teaches_session(p_session_id) then
    raise exception 'session_not_found' using errcode = '22023';
  end if;
  if v_s.status <> 'scheduled' then
    return 'already_marked';
  end if;
  if now() < v_s.scheduled_start - interval '2 hours' then
    raise exception 'not_markable' using errcode = '22023';
  end if;
  if p_prev_homework is not null and p_prev_homework not in ('done', 'partial', 'not_done') then
    raise exception 'invalid_homework' using errcode = '22023';
  end if;

  if p_held then
    update public.sessions set
      status = 'held',
      arrival_at = coalesce(arrival_at, now()),
      is_late = case when arrival_at is null then now() > scheduled_start + make_interval(mins => v_late_min) else is_late end,
      teacher_marked_at = now(),
      topic_ids = coalesce(p_topic_ids, '{}'),
      topic_text = nullif(left(btrim(coalesce(p_topic_text, '')), 500), ''),
      homework_given = coalesce(p_homework_given, false),
      homework_text = case when p_homework_given then nullif(left(btrim(coalesce(p_homework_text, '')), 500), '') end,
      client_mark_id = p_client_mark_id
    where id = p_session_id;
    if p_homework_given then
      insert into public.homework (session_id) values (p_session_id) on conflict (session_id) do nothing;
    end if;
  else
    -- Student was not available (at the door, or did not join online): counts as delivered.
    update public.sessions set status = 'student_absent', teacher_marked_at = now(), cancellation_notice_hours = 0, client_mark_id = p_client_mark_id
    where id = p_session_id;
  end if;

  if p_prev_homework is not null then
    select h.id into v_prev
    from public.homework h join public.sessions s on s.id = h.session_id
    where s.assignment_id = v_s.assignment_id and s.scheduled_start < v_s.scheduled_start and h.completion = 'unmarked'
    order by s.scheduled_start desc limit 1;
    if v_prev is not null then
      update public.homework set completion = p_prev_homework, marked_at = now(), marked_in_session_id = p_session_id where id = v_prev;
    end if;
  end if;
  return case when p_held then 'held' else 'student_absent' end;
end;
$$;

-- Opens an online class for the teacher (main or substitute) or the parent and records the
-- first join time. For the teacher, the first join is also the arrival time (late flag).
-- Returns the meeting URL; callers redirect to it.
create or replace function public.join_session(p_session_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
  v_url text;
  v_is_teacher boolean;
  v_is_parent boolean;
  v_before int := public.setting_int('join_window_before_min', 15);
begin
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found then
    raise exception 'session_not_found' using errcode = '22023';
  end if;
  v_is_teacher := public.teacher_teaches_session(p_session_id);
  v_is_parent := coalesce(public.parent_owns_assignment(v_s.assignment_id), false);
  if not (v_is_teacher or v_is_parent) then
    raise exception 'session_not_found' using errcode = '22023';
  end if;
  select coalesce(v_s.meeting_url, a.meeting_url) into v_url from public.assignments a where a.id = v_s.assignment_id;
  if v_s.mode <> 'online' or v_url is null then
    raise exception 'not_online' using errcode = '22023';
  end if;
  if v_s.status not in ('scheduled', 'held')
     or now() < v_s.scheduled_start - make_interval(mins => v_before)
     or now() > v_s.scheduled_end + interval '30 minutes' then
    raise exception 'not_joinable' using errcode = '22023';
  end if;

  if v_is_teacher then
    update public.sessions set
      teacher_joined_at = coalesce(teacher_joined_at, now()),
      arrival_at = coalesce(arrival_at, now()),
      is_late = case when arrival_at is null
                     then now() > scheduled_start + make_interval(mins => public.setting_int('late_threshold_min', 10))
                     else is_late end
    where id = p_session_id;
  else
    update public.sessions set parent_joined_at = coalesce(parent_joined_at, now()) where id = p_session_id;
  end if;
  return v_url;
end;
$$;

-- Staff hands one session to a backup online teacher ("class kabhi miss nahi hogi").
-- Pass p_teacher_id = null to remove the substitute again.
create or replace function public.staff_assign_substitute(p_session_id uuid, p_teacher_id uuid, p_meeting_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
  v_a public.assignments%rowtype;
  v_url text := nullif(btrim(coalesce(p_meeting_url, '')), '');
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found' using errcode = '22023'; end if;
  select * into v_a from public.assignments where id = v_s.assignment_id;
  if v_s.status <> 'scheduled' or v_s.scheduled_end < now() then
    raise exception 'not_substitutable' using errcode = '22023';
  end if;

  if p_teacher_id is null then
    update public.sessions set substitute_teacher_id = null,
      mode = case when v_a.mode = 'online' then 'online' else 'home' end,
      meeting_url = null, arrival_at = null, is_late = false, teacher_joined_at = null
    where id = p_session_id;
  else
    if p_teacher_id = v_a.teacher_id or not exists (
      select 1 from public.teachers t
      where t.id = p_teacher_id and t.status = 'approved' and t.teaches_online
    ) then
      raise exception 'invalid_substitute' using errcode = '22023';
    end if;
    v_url := coalesce(v_url, v_a.meeting_url);
    if v_url is null or not public.valid_meeting_url(v_url) then
      raise exception 'invalid_meeting_url' using errcode = '22023';
    end if;
    update public.sessions set substitute_teacher_id = p_teacher_id, mode = 'online', meeting_url = v_url,
      arrival_at = null, is_late = false, teacher_joined_at = null
    where id = p_session_id;
    update public.alerts set status = 'acknowledged', notes = coalesce(notes, 'backup_teacher_assigned')
    where session_id = p_session_id and status = 'open';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'session_substitute_set', 'session', p_session_id, jsonb_build_object('teacher_id', p_teacher_id));
end;
$$;

-- Staff switches one session between home and online (hybrid: rain, flood, fog, festival crowds).
create or replace function public.staff_set_session_mode(p_session_id uuid, p_mode text, p_meeting_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
  v_a public.assignments%rowtype;
  v_t public.teachers%rowtype;
  v_url text := nullif(btrim(coalesce(p_meeting_url, '')), '');
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found' using errcode = '22023'; end if;
  if v_s.status <> 'scheduled' or v_s.scheduled_end < now() or v_s.substitute_teacher_id is not null then
    raise exception 'not_changeable' using errcode = '22023';
  end if;
  select * into v_a from public.assignments where id = v_s.assignment_id;
  select * into v_t from public.teachers where id = v_a.teacher_id;
  if p_mode = 'online' then
    v_url := coalesce(v_url, v_a.meeting_url);
    if v_url is null or not public.valid_meeting_url(v_url) or not v_t.teaches_online then
      raise exception 'invalid_mode' using errcode = '22023';
    end if;
    update public.sessions set mode = 'online', meeting_url = case when v_url = v_a.meeting_url then null else v_url end
    where id = p_session_id;
  elsif p_mode = 'home' then
    if not v_t.teaches_home then raise exception 'invalid_mode' using errcode = '22023'; end if;
    update public.sessions set mode = 'home', meeting_url = null where id = p_session_id;
  else
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Read functions (new columns)
-- -----------------------------------------------------------------------------

drop function public.teacher_sessions(timestamptz, timestamptz);
create or replace function public.teacher_sessions(p_from timestamptz, p_to timestamptz)
returns table (
  session_id uuid, assignment_id uuid, scheduled_start timestamptz, scheduled_end timestamptz, status text,
  arrival_at timestamptz, is_late boolean, parent_confirmation text, topic_text text, homework_text text,
  child_first_name text, class text, board text, subjects text[], locality text, address text,
  prev_homework_text text, mode text, has_meeting_link boolean, is_substitute boolean, covered_by_backup boolean
)
language sql stable security definer set search_path = ''
as $$
  select se.id, a.id, se.scheduled_start, se.scheduled_end, se.status, se.arrival_at, se.is_late, se.parent_confirmation,
    se.topic_text, se.homework_text, st.first_name, st.class, st.board, a.subjects, pa.locality,
    -- Exact address only for the assigned teacher, for a home class, on a current assignment.
    case when a.status in ('active', 'paused') and se.mode = 'home' and se.substitute_teacher_id is null then pa.address end,
    (select ps.homework_text from public.sessions ps join public.homework h on h.session_id = ps.id
     where ps.assignment_id = a.id and ps.scheduled_start < se.scheduled_start and h.completion = 'unmarked'
     order by ps.scheduled_start desc limit 1),
    se.mode,
    coalesce(se.meeting_url, a.meeting_url) is not null,
    coalesce(se.substitute_teacher_id = public.current_teacher_id(), false),
    se.substitute_teacher_id is not null and se.substitute_teacher_id is distinct from public.current_teacher_id()
  from public.sessions se
  join public.assignments a on a.id = se.assignment_id
  join public.students st on st.id = a.student_id
  join public.parents pa on pa.id = st.parent_id
  where public.current_teacher_id() in (a.teacher_id, se.substitute_teacher_id)
    and se.scheduled_start >= p_from and se.scheduled_start < p_to
  order by se.scheduled_start
  limit 200
$$;

drop function public.parent_assignments();
create or replace function public.parent_assignments()
returns table (
  assignment_id uuid, student_id uuid, child_first_name text, class text, board text, subjects text[],
  status text, fee_paise_per_cycle int, sessions_per_cycle int, schedule jsonb, started_at timestamptz,
  guarantee_ends_at timestamptz, teacher_id uuid, teacher_name text, qualification text,
  experience_years int, rating_avg numeric, rating_count int, has_photo boolean,
  mode text, commission_pct numeric
)
language sql stable security definer set search_path = ''
as $$
  select a.id, st.id, st.first_name, st.class, st.board, a.subjects, a.status, a.fee_paise_per_cycle,
    a.sessions_per_cycle, a.schedule, a.started_at, a.guarantee_ends_at, t.id, p.full_name,
    t.qualification, t.experience_years, t.rating_avg, t.rating_count, t.photo_path is not null,
    a.mode, a.commission_pct
  from public.assignments a
  join public.students st on st.id = a.student_id
  join public.teachers t on t.id = a.teacher_id
  join public.profiles p on p.id = t.profile_id
  where st.parent_id = public.current_parent_id()
  order by (a.status = 'ended'), a.created_at desc
$$;

drop function public.teacher_offers();
create or replace function public.teacher_offers()
returns table (
  offer_id uuid, status text, sent_at timestamptz, request_id uuid, child_first_name text, class text, board text,
  subjects text[], locality text, preferred_slots jsonb, mode text
)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.status, o.sent_at, r.id, s.first_name, s.class, s.board, r.subjects, r.locality, r.preferred_slots, r.mode
  from public.offers o
  join public.requests r on r.id = o.request_id
  left join public.students s on s.id = r.student_id
  where o.teacher_id = public.current_teacher_id()
    and o.status in ('sent', 'accepted')
  order by o.sent_at desc
  limit 50
$$;

-- -----------------------------------------------------------------------------
-- 9. Sarita neutral tests and the guarantee
-- -----------------------------------------------------------------------------

create or replace function public.staff_add_neutral_test(
  p_assignment_id uuid, p_type text, p_subject text, p_score numeric, p_max numeric, p_taken_on date, p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.assignments a where a.id = p_assignment_id) then
    raise exception 'assignment_not_found' using errcode = '22023';
  end if;
  if p_type not in ('baseline', 'monthly') or p_max is null or p_max <= 0 or p_score is null or p_score < 0 or p_score > p_max then
    raise exception 'invalid_score' using errcode = '22023';
  end if;
  if coalesce(btrim(p_subject), '') = '' or p_taken_on is null or p_taken_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  insert into public.assessments (assignment_id, type, subject, score, max_score, taken_on, notes, entered_by, source)
  values (p_assignment_id, p_type, left(btrim(p_subject), 40), p_score, p_max, p_taken_on,
          nullif(left(btrim(coalesce(p_notes, '')), 500), ''), (select auth.uid()), 'sarita')
  returning id into v_id;
  return v_id;
end;
$$;

-- Replacement is free at any time; a refund can be requested only inside the guarantee window.
create or replace function public.parent_request_replacement(p_assignment_id uuid, p_reason text, p_outcome text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_ends timestamptz;
begin
  if not public.parent_owns_assignment(p_assignment_id) then
    raise exception 'assignment_not_found' using errcode = '22023';
  end if;
  if p_reason not in ('teacher_late', 'teaching_quality', 'behaviour', 'timing', 'other') or p_outcome not in ('new_teacher', 'refund') then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  select guarantee_ends_at into v_ends from public.assignments where id = p_assignment_id;
  if p_outcome = 'refund' and (v_ends is null or v_ends < now()) then
    raise exception 'refund_window_closed' using errcode = '22023';
  end if;
  select id into v_id from public.replacements where assignment_id = p_assignment_id and status = 'open';
  if v_id is not null then return v_id; end if;
  insert into public.replacements (assignment_id, reason_code, outcome, requested_by)
  values (p_assignment_id, p_reason, p_outcome, (select auth.uid()))
  returning id into v_id;
  insert into public.alerts (type, assignment_id, severity, due_by, dedupe_key, notes)
  values ('replacement_request', p_assignment_id, 'high', now() + interval '24 hours', 'replacement:' || v_id, p_reason || ' → ' || p_outcome)
  on conflict (dedupe_key) do nothing;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Grants for new and replaced functions
-- -----------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array[
    'teacher_check_in(uuid)',
    'teacher_mark_session(uuid, boolean, uuid[], text, boolean, text, text, uuid)',
    'join_session(uuid)',
    'staff_assign_substitute(uuid, uuid, text)',
    'staff_set_session_mode(uuid, text, text)',
    'teacher_sessions(timestamptz, timestamptz)',
    'parent_assignments()',
    'teacher_offers()',
    'staff_add_neutral_test(uuid, text, text, numeric, numeric, date, text)',
    'parent_request_replacement(uuid, text, text)',
    'session_teacher_id(uuid)',
    'teacher_teaches_session(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
revoke execute on function public.valid_meeting_url(text) from public, anon;
grant execute on function public.valid_meeting_url(text) to authenticated, service_role;
