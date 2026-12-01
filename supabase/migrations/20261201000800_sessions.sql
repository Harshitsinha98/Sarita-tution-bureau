-- =============================================================================
-- Sessions (M6): generation, teacher check-in and 3-tap marking, homework,
-- parent confirm/dispute, cancellations, staff resolution with credits,
-- and data functions for the teacher, parent and student screens.
-- =============================================================================

alter table public.homework add column student_done_at timestamptz;
-- Student login PINs (scrypt hashes). Server-only: RLS on, no policies, no grants to browsers.
create table public.student_pins (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references public.students (id) on delete cascade,
  pin_hash text not null,
  enabled boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.student_pins enable row level security;
revoke all on public.student_pins from anon, authenticated;
grant all on public.student_pins to service_role;
create trigger set_updated_at before update on public.student_pins for each row execute function public.set_updated_at();

create or replace function public.setting_numeric(p_key text, p_default numeric)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (s.value #>> '{}')::numeric from public.app_settings s where s.key = p_key), p_default)
$$;

-- Creates sessions for the next p_days days from each active assignment's weekly schedule.
-- Safe to re-run: (assignment_id, scheduled_start) is unique.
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
    select a.id as assignment_id, d.d,
      ((d.d + (e ->> 'start')::time) at time zone 'Asia/Kolkata') as starts,
      (e ->> 'minutes')::int as minutes
    from public.assignments a
    cross join lateral jsonb_array_elements(a.schedule) e
    join days d on extract(isodow from d.d)::int = (e ->> 'weekday')::int
    where a.status = 'active'
      and d.d >= coalesce((a.started_at at time zone 'Asia/Kolkata')::date, d.d)
  ),
  inserted as (
    insert into public.sessions (assignment_id, billing_cycle_id, scheduled_start, scheduled_end)
    select s.assignment_id,
      (select bc.id from public.billing_cycles bc
       where bc.assignment_id = s.assignment_id and s.d between bc.period_start and bc.period_end
       order by bc.cycle_no desc limit 1),
      s.starts, s.starts + make_interval(mins => s.minutes)
    from slots s
    where s.starts > now() - interval '1 day'
    on conflict (assignment_id, scheduled_start) do nothing
    returning 1
  )
  select count(*) into v_count from inserted;
  return v_count;
end;
$$;

-- Teacher taps "I have arrived". Arrival time is the server clock; late flag from settings.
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
  if not found or not public.teacher_owns_assignment(v_s.assignment_id) then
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

-- The 3-tap mark after class. Idempotent per client_mark_id (offline queue retries).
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
  if not found or not public.teacher_owns_assignment(v_s.assignment_id) then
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
    -- Student was not available at the door: counts as delivered (short notice).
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

-- Parent (or the server, for one-tap links) confirms or disputes a session.
create or replace function public.confirm_session(p_session_id uuid, p_confirmed boolean, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
begin
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found or not (public.is_service_role() or public.parent_owns_assignment(v_s.assignment_id)) then
    raise exception 'session_not_found' using errcode = '22023';
  end if;
  if v_s.parent_confirmation in ('confirmed', 'disputed') then
    return v_s.parent_confirmation;
  end if;
  if v_s.scheduled_start > now() then
    raise exception 'not_yet' using errcode = '22023';
  end if;
  if p_confirmed then
    update public.sessions set parent_confirmation = 'confirmed', parent_confirmed_at = now(),
      payout_eligible = status in ('held', 'student_absent')
    where id = p_session_id;
    return 'confirmed';
  end if;
  update public.sessions set parent_confirmation = 'disputed', parent_confirmed_at = now(),
    dispute_reason = nullif(left(btrim(coalesce(p_reason, '')), 300), ''), payout_eligible = false
  where id = p_session_id;
  insert into public.alerts (type, assignment_id, session_id, severity, due_by, dedupe_key, notes)
  values ('session_disputed', v_s.assignment_id, p_session_id, 'high', now() + interval '24 hours', 'dispute:' || p_session_id, nullif(left(btrim(coalesce(p_reason, '')), 300), ''))
  on conflict (dedupe_key) do nothing;
  return 'disputed';
end;
$$;

-- Parent cancels a future class. Enough notice => rescheduled (not counted); otherwise it counts.
create or replace function public.parent_cancel_session(p_session_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
  v_hours numeric;
begin
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found or not public.parent_owns_assignment(v_s.assignment_id) then
    raise exception 'session_not_found' using errcode = '22023';
  end if;
  if v_s.status <> 'scheduled' or v_s.scheduled_start < now() then
    raise exception 'not_cancellable' using errcode = '22023';
  end if;
  v_hours := extract(epoch from (v_s.scheduled_start - now())) / 3600.0;
  if v_hours >= public.setting_numeric('reschedule_notice_hours', 6) then
    update public.sessions set status = 'rescheduled', cancellation_notice_hours = round(v_hours, 2) where id = p_session_id;
    return 'rescheduled';
  end if;
  update public.sessions set status = 'student_absent', cancellation_notice_hours = round(v_hours, 2),
    parent_confirmation = 'confirmed', parent_confirmed_at = now(), payout_eligible = true
  where id = p_session_id;
  return 'student_absent';
end;
$$;

-- Staff settles a session (e.g. after a dispute or a no-show). Teacher absence creates a parent credit.
create or replace function public.staff_resolve_session(p_session_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.sessions%rowtype;
  v_value int;
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_status not in ('held', 'teacher_absent', 'student_absent', 'cancelled', 'rescheduled') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select * into v_s from public.sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found' using errcode = '22023'; end if;

  update public.sessions set
    status = p_status,
    teacher_marked_at = coalesce(teacher_marked_at, now()),
    parent_confirmation = case when parent_confirmation = 'pending' or p_status = 'teacher_absent' then 'confirmed' else parent_confirmation end,
    parent_confirmed_at = coalesce(parent_confirmed_at, now()),
    payout_eligible = p_status in ('held', 'student_absent')
  where id = p_session_id;

  if p_status = 'teacher_absent' then
    select coalesce(floor(bc.amount_paise::numeric / nullif(bc.sessions_planned, 0)), floor(a.fee_paise_per_cycle::numeric / a.sessions_per_cycle))::int
    into v_value
    from public.assignments a
    left join public.billing_cycles bc on bc.id = v_s.billing_cycle_id
    where a.id = v_s.assignment_id;
    if v_value > 0 then
      insert into public.credits (assignment_id, amount_paise, reason, source_session_id, created_by)
      values (v_s.assignment_id, v_value, 'teacher_absent', p_session_id, (select auth.uid()))
      on conflict (source_session_id) do nothing;
    end if;
  end if;

  update public.alerts set status = 'resolved', resolved_by = (select auth.uid()), resolved_at = now(),
    notes = coalesce(nullif(p_note, ''), notes)
  where session_id = p_session_id and status <> 'resolved';
end;
$$;

-- Job: auto-confirm marked sessions after auto_confirm_hours unless disputed.
create or replace function public.auto_confirm_sessions()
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
  update public.sessions
  set parent_confirmation = 'auto_confirmed', parent_confirmed_at = now(), payout_eligible = true
  where parent_confirmation = 'pending'
    and status in ('held', 'student_absent')
    and coalesce(teacher_marked_at, scheduled_end) < now() - make_interval(hours => public.setting_int('auto_confirm_hours', 48));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Read functions for the panels
-- -----------------------------------------------------------------------------

-- Teacher's sessions in a time window, with the student details they need (address only for
-- current assignments) and the previous unmarked homework.
create or replace function public.teacher_sessions(p_from timestamptz, p_to timestamptz)
returns table (
  session_id uuid, assignment_id uuid, scheduled_start timestamptz, scheduled_end timestamptz, status text,
  arrival_at timestamptz, is_late boolean, parent_confirmation text, topic_text text, homework_text text,
  child_first_name text, class text, board text, subjects text[], locality text, address text,
  prev_homework_text text
)
language sql stable security definer set search_path = ''
as $$
  select se.id, a.id, se.scheduled_start, se.scheduled_end, se.status, se.arrival_at, se.is_late, se.parent_confirmation,
    se.topic_text, se.homework_text, st.first_name, st.class, st.board, a.subjects, pa.locality,
    case when a.status in ('active', 'paused') then pa.address end,
    (select ps.homework_text from public.sessions ps join public.homework h on h.session_id = ps.id
     where ps.assignment_id = a.id and ps.scheduled_start < se.scheduled_start and h.completion = 'unmarked'
     order by ps.scheduled_start desc limit 1)
  from public.sessions se
  join public.assignments a on a.id = se.assignment_id
  join public.students st on st.id = a.student_id
  join public.parents pa on pa.id = st.parent_id
  where a.teacher_id = public.current_teacher_id()
    and se.scheduled_start >= p_from and se.scheduled_start < p_to
  order by se.scheduled_start
  limit 200
$$;

-- Parent's assignments with the teacher's public profile (no phone).
create or replace function public.parent_assignments()
returns table (
  assignment_id uuid, student_id uuid, child_first_name text, class text, board text, subjects text[],
  status text, fee_paise_per_cycle int, sessions_per_cycle int, schedule jsonb, started_at timestamptz,
  guarantee_ends_at timestamptz, teacher_id uuid, teacher_name text, qualification text,
  experience_years int, rating_avg numeric, rating_count int, has_photo boolean
)
language sql stable security definer set search_path = ''
as $$
  select a.id, st.id, st.first_name, st.class, st.board, a.subjects, a.status, a.fee_paise_per_cycle,
    a.sessions_per_cycle, a.schedule, a.started_at, a.guarantee_ends_at, t.id, p.full_name,
    t.qualification, t.experience_years, t.rating_avg, t.rating_count, t.photo_path is not null
  from public.assignments a
  join public.students st on st.id = a.student_id
  join public.teachers t on t.id = a.teacher_id
  join public.profiles p on p.id = t.profile_id
  where st.parent_id = public.current_parent_id()
  order by (a.status = 'ended'), a.created_at desc
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'generate_sessions(int)', 'teacher_check_in(uuid)',
    'teacher_mark_session(uuid, boolean, uuid[], text, boolean, text, text, uuid)',
    'confirm_session(uuid, boolean, text)', 'parent_cancel_session(uuid)',
    'staff_resolve_session(uuid, text, text)', 'auto_confirm_sessions()',
    'teacher_sessions(timestamptz, timestamptz)', 'parent_assignments()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
revoke execute on function public.setting_numeric(text, numeric) from public, anon, authenticated;
grant execute on function public.setting_numeric(text, numeric) to service_role;

-- -----------------------------------------------------------------------------
-- Teacher: test marks. Parent: monthly rating, replacement/refund request.
-- -----------------------------------------------------------------------------

create or replace function public.teacher_add_assessment(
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
  if not (public.teacher_owns_assignment(p_assignment_id) or coalesce(public.is_staff(), false)) then
    raise exception 'assignment_not_found' using errcode = '22023';
  end if;
  if p_type not in ('baseline', 'monthly', 'adhoc') or p_max is null or p_max <= 0 or p_score is null or p_score < 0 or p_score > p_max then
    raise exception 'invalid_score' using errcode = '22023';
  end if;
  if p_taken_on is null or p_taken_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  insert into public.assessments (assignment_id, type, subject, score, max_score, taken_on, notes, entered_by)
  values (p_assignment_id, p_type, left(p_subject, 40), p_score, p_max, p_taken_on, nullif(left(btrim(coalesce(p_notes, '')), 500), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.parent_submit_feedback(p_assignment_id uuid, p_rating int, p_comment text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
  v_teacher uuid;
begin
  if not public.parent_owns_assignment(p_assignment_id) then
    raise exception 'assignment_not_found' using errcode = '22023';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'invalid_rating' using errcode = '22023';
  end if;
  insert into public.feedback (assignment_id, period_start, rating, comment, submitted_by, response_due_at)
  values (p_assignment_id, v_period, p_rating, nullif(left(btrim(coalesce(p_comment, '')), 1000), ''), (select auth.uid()),
          case when p_rating <= 3 or coalesce(btrim(p_comment), '') <> '' then now() + interval '48 hours' end)
  on conflict (assignment_id, period_start) do update
    set rating = excluded.rating, comment = excluded.comment, response_due_at = excluded.response_due_at;

  select teacher_id into v_teacher from public.assignments where id = p_assignment_id;
  update public.teachers t set
    rating_avg = x.avg, rating_count = x.cnt
  from (
    select round(avg(f.rating)::numeric, 2) as avg, count(*)::int as cnt
    from public.feedback f join public.assignments a on a.id = f.assignment_id
    where a.teacher_id = v_teacher
  ) x
  where t.id = v_teacher;

  if p_rating <= 3 then
    insert into public.alerts (type, assignment_id, teacher_id, severity, due_by, dedupe_key)
    values ('low_rating', p_assignment_id, v_teacher, 'high', now() + interval '48 hours', 'low_rating:' || p_assignment_id || ':' || v_period)
    on conflict (dedupe_key) do nothing;
  elsif coalesce(btrim(p_comment), '') <> '' then
    insert into public.alerts (type, assignment_id, teacher_id, severity, due_by, dedupe_key)
    values ('feedback_response', p_assignment_id, v_teacher, 'medium', now() + interval '48 hours', 'feedback:' || p_assignment_id || ':' || v_period)
    on conflict (dedupe_key) do nothing;
  end if;
end;
$$;

create or replace function public.parent_request_replacement(p_assignment_id uuid, p_reason text, p_outcome text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.parent_owns_assignment(p_assignment_id) then
    raise exception 'assignment_not_found' using errcode = '22023';
  end if;
  if p_reason not in ('teacher_late', 'teaching_quality', 'behaviour', 'timing', 'other') or p_outcome not in ('new_teacher', 'refund') then
    raise exception 'invalid_reason' using errcode = '22023';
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

do $$
declare
  f text;
begin
  foreach f in array array[
    'teacher_add_assessment(uuid, text, text, numeric, numeric, date, text)',
    'parent_submit_feedback(uuid, int, text)',
    'parent_request_replacement(uuid, text, text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
