-- =============================================================================
-- Roles, profile creation, RLS helper functions, Row Level Security, grants.
--
-- Model:
--   * profiles.role is the source of truth (admin | ops | teacher | parent).
--   * New auth users get a profile automatically; role comes from app_metadata.role
--     (only the service role can set that), otherwise 'parent'.
--   * Default deny: every table has RLS on; access is granted per role below.
--   * Cross-table checks use SECURITY DEFINER helpers to avoid policy recursion.
--   * Parent/teacher write policies are added in the milestone that needs them.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Profile creation on sign-up
-- -----------------------------------------------------------------------------

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(new.raw_app_meta_data ->> 'role', 'parent');
  v_phone text := nullif(new.phone, '');
begin
  if v_role not in ('admin', 'ops', 'teacher', 'parent') then
    v_role := 'parent';
  end if;
  if v_phone is not null and left(v_phone, 1) <> '+' then
    v_phone := '+' || v_phone;
  end if;

  insert into public.profiles (id, role, phone, email, full_name)
  values (
    new.id,
    v_role,
    v_phone,
    nullif(new.email, ''),
    nullif(left(new.raw_user_meta_data ->> 'full_name', 120), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Keep profiles.phone in sync if the auth phone changes.
create or replace function public.handle_auth_user_phone_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set phone = case
    when nullif(new.phone, '') is null then null
    when left(new.phone, 1) = '+' then new.phone
    else '+' || new.phone
  end
  where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_phone_changed
  after update of phone on auth.users
  for each row when (old.phone is distinct from new.phone)
  execute function public.handle_auth_user_phone_change();

-- -----------------------------------------------------------------------------
-- RLS helpers (SECURITY DEFINER: read their own tables without triggering RLS)
-- -----------------------------------------------------------------------------

create or replace function public.current_profile_role()
returns text
language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid()) and p.is_active
$$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.current_profile_role() in ('admin', 'ops'), false)
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.current_profile_role() = 'admin', false)
$$;

create or replace function public.current_parent_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select pa.id
  from public.parents pa
  join public.profiles p on p.id = pa.profile_id
  where pa.profile_id = (select auth.uid()) and p.is_active and p.role = 'parent'
$$;

create or replace function public.current_teacher_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select t.id
  from public.teachers t
  join public.profiles p on p.id = t.profile_id
  where t.profile_id = (select auth.uid()) and p.is_active and p.role = 'teacher'
$$;

create or replace function public.parent_owns_assignment(p_assignment_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.assignments a
    join public.students s on s.id = a.student_id
    where a.id = p_assignment_id and s.parent_id = public.current_parent_id()
  )
$$;

create or replace function public.teacher_owns_assignment(p_assignment_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.assignments a
    where a.id = p_assignment_id and a.teacher_id = public.current_teacher_id()
  )
$$;

-- "Assigned" = a current (not ended) assignment with an approved teacher.
create or replace function public.teacher_assigned_to_student(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.assignments a
    join public.teachers t on t.id = a.teacher_id
    where a.student_id = p_student_id
      and a.teacher_id = public.current_teacher_id()
      and a.status in ('pending_payment', 'active', 'paused')
      and t.status = 'approved'
  )
$$;

create or replace function public.parent_owns_request(p_request_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.requests r
    where r.id = p_request_id and r.parent_id = public.current_parent_id()
  )
$$;

create or replace function public.teacher_has_offer(p_request_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.offers o
    where o.request_id = p_request_id
      and o.teacher_id = public.current_teacher_id()
      and o.status in ('sent', 'accepted')
  )
$$;

create or replace function public.parent_owns_session(p_session_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.sessions se
    where se.id = p_session_id and public.parent_owns_assignment(se.assignment_id)
  )
$$;

create or replace function public.teacher_owns_session(p_session_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.sessions se
    where se.id = p_session_id and public.teacher_owns_assignment(se.assignment_id)
  )
$$;

create or replace function public.parent_owns_billing_cycle(p_cycle_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.billing_cycles bc
    where bc.id = p_cycle_id and public.parent_owns_assignment(bc.assignment_id)
  )
$$;

create or replace function public.parent_owns_payment(p_payment_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.payments pm
    where pm.id = p_payment_id and public.parent_owns_billing_cycle(pm.billing_cycle_id)
  )
$$;

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------

-- Users may edit their own name/language/opt-in, but never their role, active flag, phone or id.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.id is distinct from old.id
      or new.role is distinct from old.role
      or new.is_active is distinct from old.is_active
      or new.phone is distinct from old.phone then
      raise exception 'Not allowed to change protected profile fields' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- audit_log is append-only for everyone, including the service role.
create or replace function public.guard_audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;

create trigger guard_audit_log_update
  before update or delete on public.audit_log
  for each row execute function public.guard_audit_log_immutable();

-- -----------------------------------------------------------------------------
-- Grants (explicit, so behaviour does not depend on project defaults)
-- -----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;

revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

grant select on public.app_settings, public.localities, public.topics_catalog to anon;

-- Server-only tables.
revoke all on public.otp_attempts, public.webhook_events from authenticated;
-- Written only by server code (service role).
revoke insert, update, delete on public.audit_log, public.notification_log, public.payments, public.consents
  from authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- Staff (admin + ops) manage most tables. Exceptions below: refunds, app_settings,
-- payments, audit_log, notification_log, consents.
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'parents', 'students', 'teachers', 'teacher_documents', 'teacher_references',
    'requests', 'offers', 'demos', 'assignments', 'billing_cycles', 'credits', 'sessions',
    'homework', 'assessments', 'monthly_reports', 'alerts', 'replacements', 'feedback',
    'payouts', 'localities', 'topics_catalog', 'data_deletion_requests'
  ] loop
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())',
      t || '_staff_all', t
    );
  end loop;
end;
$$;

-- profiles
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- consents
create policy consents_select_own on public.consents
  for select to authenticated using (profile_id = (select auth.uid()));
create policy consents_select_staff on public.consents
  for select to authenticated using (public.is_staff());

-- parents (teachers have no access: the address lives here)
create policy parents_select_own on public.parents
  for select to authenticated using (profile_id = (select auth.uid()));
create policy parents_insert_own on public.parents
  for insert to authenticated
  with check (profile_id = (select auth.uid()) and public.current_profile_role() = 'parent');
create policy parents_update_own on public.parents
  for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));

-- students
create policy students_select_parent on public.students
  for select to authenticated using (parent_id = public.current_parent_id());
create policy students_insert_parent on public.students
  for insert to authenticated with check (parent_id = public.current_parent_id());
create policy students_update_parent on public.students
  for update to authenticated
  using (parent_id = public.current_parent_id()) with check (parent_id = public.current_parent_id());
create policy students_select_teacher on public.students
  for select to authenticated using (public.teacher_assigned_to_student(id));

-- teachers and their verification records
create policy teachers_select_own on public.teachers
  for select to authenticated using (profile_id = (select auth.uid()));
create policy teacher_documents_select_own on public.teacher_documents
  for select to authenticated using (teacher_id = public.current_teacher_id());
create policy teacher_references_select_own on public.teacher_references
  for select to authenticated using (teacher_id = public.current_teacher_id());

-- requests
create policy requests_select_parent on public.requests
  for select to authenticated using (parent_id = public.current_parent_id());
create policy requests_insert_parent on public.requests
  for insert to authenticated
  with check (parent_id = public.current_parent_id() and status = 'new' and assigned_admin is null);
create policy requests_select_teacher_offer on public.requests
  for select to authenticated using (public.teacher_has_offer(id));

-- offers / demos
create policy offers_select_teacher on public.offers
  for select to authenticated using (teacher_id = public.current_teacher_id());
create policy demos_select_teacher on public.demos
  for select to authenticated using (teacher_id = public.current_teacher_id());
create policy demos_select_parent on public.demos
  for select to authenticated using (public.parent_owns_request(request_id));

-- assignments
create policy assignments_select_parent on public.assignments
  for select to authenticated using (public.parent_owns_assignment(id));
create policy assignments_select_teacher on public.assignments
  for select to authenticated using (teacher_id = public.current_teacher_id());

-- money (parents see their own; teachers never see fees or payments)
create policy billing_cycles_select_parent on public.billing_cycles
  for select to authenticated using (public.parent_owns_assignment(assignment_id));
create policy payments_select_parent on public.payments
  for select to authenticated using (public.parent_owns_billing_cycle(billing_cycle_id));
create policy payments_select_staff on public.payments
  for select to authenticated using (public.is_staff());
create policy credits_select_parent on public.credits
  for select to authenticated using (public.parent_owns_assignment(assignment_id));

-- refunds: staff read, admin only write (ops cannot issue refunds)
create policy refunds_select_parent on public.refunds
  for select to authenticated using (public.parent_owns_payment(payment_id));
create policy refunds_select_staff on public.refunds
  for select to authenticated using (public.is_staff());
create policy refunds_insert_admin on public.refunds
  for insert to authenticated with check (public.is_admin());
create policy refunds_update_admin on public.refunds
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- sessions, homework, assessments, reports
create policy sessions_select_parent on public.sessions
  for select to authenticated using (public.parent_owns_assignment(assignment_id));
create policy sessions_select_teacher on public.sessions
  for select to authenticated using (public.teacher_owns_assignment(assignment_id));
create policy homework_select_parent on public.homework
  for select to authenticated using (public.parent_owns_session(session_id));
create policy homework_select_teacher on public.homework
  for select to authenticated using (public.teacher_owns_session(session_id));
create policy assessments_select_parent on public.assessments
  for select to authenticated using (public.parent_owns_assignment(assignment_id));
create policy assessments_select_teacher on public.assessments
  for select to authenticated using (public.teacher_owns_assignment(assignment_id));
create policy monthly_reports_select_parent on public.monthly_reports
  for select to authenticated using (sent_at is not null and public.parent_owns_assignment(assignment_id));
create policy monthly_reports_select_teacher on public.monthly_reports
  for select to authenticated using (public.teacher_owns_assignment(assignment_id));

-- replacements, feedback
create policy replacements_select_parent on public.replacements
  for select to authenticated using (public.parent_owns_assignment(assignment_id));
create policy feedback_select_parent on public.feedback
  for select to authenticated using (public.parent_owns_assignment(assignment_id));

-- payouts: teachers see their own
create policy payouts_select_teacher on public.payouts
  for select to authenticated using (teacher_id = public.current_teacher_id());

-- staff-only read tables
create policy notification_log_select_staff on public.notification_log
  for select to authenticated using (public.is_staff());
create policy audit_log_select_staff on public.audit_log
  for select to authenticated using (public.is_staff());

-- app_settings: public keys for everyone, all keys for staff, writes by admin only
create policy app_settings_select_public on public.app_settings
  for select to anon, authenticated using (is_public);
create policy app_settings_select_staff on public.app_settings
  for select to authenticated using (public.is_staff());
create policy app_settings_insert_admin on public.app_settings
  for insert to authenticated with check (public.is_admin());
create policy app_settings_update_admin on public.app_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy app_settings_delete_admin on public.app_settings
  for delete to authenticated using (public.is_admin());

-- catalogs: active rows are public
create policy localities_select_active on public.localities
  for select to anon, authenticated using (is_active);
create policy topics_catalog_select_active on public.topics_catalog
  for select to anon, authenticated using (is_active);

-- data deletion requests
create policy data_deletion_select_own on public.data_deletion_requests
  for select to authenticated using (profile_id = (select auth.uid()));
create policy data_deletion_insert_own on public.data_deletion_requests
  for insert to authenticated with check (profile_id = (select auth.uid()) and status = 'pending');

-- otp_attempts, webhook_events: RLS on, no policies => service role only.
