-- =============================================================================
-- Enrollment, billing cycles and payments (M5).
-- Payment processing is idempotent: replaying a Razorpay webhook never pays twice.
-- =============================================================================

-- True when the request comes from server code using the service-role key.
-- (Inside SECURITY DEFINER functions current_user is the owner, so check the JWT role instead.)
create or replace function public.is_service_role()
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
$$;

-- Schedule format: [{"weekday": 1-7 (ISO, 1 = Monday), "start": "HH:MM" (IST), "minutes": 30-180}]
create or replace function public.valid_schedule(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 1 and 7
    and not exists (
      select 1 from jsonb_array_elements(p) e
      where not (
        (e ->> 'weekday') ~ '^[1-7]$'
        and (e ->> 'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and (e ->> 'minutes') ~ '^[0-9]{2,3}$'
        and (e ->> 'minutes')::int between 30 and 180
      )
    )
$$;

alter table public.assignments add constraint assignments_schedule_valid check (public.valid_schedule(schedule) or schedule = '[]'::jsonb);

-- Payable amount for a cycle (fee - credits + tax).
create or replace function public.cycle_payable_paise(p_cycle public.billing_cycles)
returns int
language sql immutable set search_path = ''
as $$
  select greatest(0, p_cycle.amount_paise - p_cycle.credit_applied_paise + p_cycle.tax_paise)
$$;

-- Creates billing cycle N+1 (or the first one) for an assignment, applying unused credits.
create or replace function public.create_next_cycle(p_assignment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assignments%rowtype;
  v_last public.billing_cycles%rowtype;
  v_start date;
  v_end date;
  v_credit int;
  v_tax_pct numeric := coalesce((select (s.value #>> '{}')::numeric from public.app_settings s where s.key = 'tax_rate_pct'), 0);
  v_id uuid;
  v_tax int;
begin
  if not (coalesce(public.is_staff(), false) or public.is_service_role()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_a from public.assignments where id = p_assignment_id for update;
  if not found or v_a.status = 'ended' then
    raise exception 'assignment_not_billable' using errcode = '22023';
  end if;

  select * into v_last from public.billing_cycles where assignment_id = p_assignment_id order by cycle_no desc limit 1;
  if found and v_last.status in ('due', 'overdue') then
    return v_last.id; -- an unpaid cycle already exists
  end if;
  v_start := coalesce(v_last.period_end + 1, (coalesce(v_a.started_at, now()) at time zone 'Asia/Kolkata')::date);
  v_end := (v_start + interval '1 month' - interval '1 day')::date;

  select coalesce(sum(c.amount_paise), 0) into v_credit
  from public.credits c
  where c.assignment_id = p_assignment_id and c.applied_to_cycle_id is null and not c.refunded;
  v_credit := least(v_credit, v_a.fee_paise_per_cycle);
  v_tax := round((v_a.fee_paise_per_cycle - v_credit) * v_tax_pct / 100.0);

  insert into public.billing_cycles (assignment_id, cycle_no, period_start, period_end, sessions_planned, amount_paise, credit_applied_paise, tax_paise, due_date)
  values (p_assignment_id, coalesce(v_last.cycle_no, 0) + 1, v_start, v_end, v_a.sessions_per_cycle, v_a.fee_paise_per_cycle, v_credit, v_tax, v_start)
  returning id into v_id;

  -- Mark the credits used (oldest first) up to the applied amount.
  if v_credit > 0 then
    update public.credits c set applied_to_cycle_id = v_id, applied_at = now()
    where c.id in (
      select id from (
        select id, sum(amount_paise) over (order by created_at, id) as running
        from public.credits
        where assignment_id = p_assignment_id and applied_to_cycle_id is null and not refunded
      ) x where x.running <= v_credit
    );
  end if;
  return v_id;
end;
$$;

create or replace function public.staff_create_enrollment(
  p_request_id uuid,
  p_teacher_id uuid,
  p_fee_paise int,
  p_sessions int,
  p_commission_pct numeric,
  p_schedule jsonb,
  p_start_date date,
  p_baseline jsonb default '[]'::jsonb
)
returns table (assignment_id uuid, billing_cycle_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.requests%rowtype;
  v_assignment uuid;
  v_cycle uuid;
  v_item jsonb;
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_req from public.requests where id = p_request_id for update;
  if not found or v_req.student_id is null then
    raise exception 'request_not_found' using errcode = '22023';
  end if;
  if not exists (select 1 from public.teachers t where t.id = p_teacher_id and t.status = 'approved') then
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

  insert into public.assignments (student_id, teacher_id, request_id, subjects, schedule, fee_paise_per_cycle, sessions_per_cycle, commission_pct, status, started_at)
  values (v_req.student_id, p_teacher_id, p_request_id, v_req.subjects, p_schedule, p_fee_paise, p_sessions, p_commission_pct, 'pending_payment',
          (p_start_date::timestamp at time zone 'Asia/Kolkata'))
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

-- Marks a cycle paid and activates the assignment. Called only from the two payment paths below.
create or replace function public.apply_cycle_payment(p_cycle_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cycle public.billing_cycles%rowtype;
  v_days int := coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = 'guarantee_days'), 14);
begin
  select * into v_cycle from public.billing_cycles where id = p_cycle_id for update;
  if v_cycle.status = 'paid' then return; end if;
  update public.billing_cycles set status = 'paid', paid_at = now() where id = p_cycle_id;
  update public.assignments
  set status = 'active',
      started_at = coalesce(started_at, now()),
      guarantee_ends_at = coalesce(guarantee_ends_at, greatest(now(), coalesce(started_at, now())) + make_interval(days => v_days))
  where id = v_cycle.assignment_id and status in ('pending_payment', 'paused');
  update public.requests r set status = 'active'
  from public.assignments a
  where a.id = v_cycle.assignment_id and r.id = a.request_id and r.status in ('demo_done', 'paid', 'matched', 'demo_scheduled', 'at_risk');
end;
$$;
revoke execute on function public.apply_cycle_payment(uuid) from public, anon, authenticated;

-- Razorpay webhook (service role only). Returns processed | duplicate | amount_mismatch | unknown_cycle.
create or replace function public.record_razorpay_payment(
  p_event_id text,
  p_event_type text,
  p_cycle_id uuid,
  p_payment_id text,
  p_order_id text,
  p_amount_paise int,
  p_method text,
  p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cycle public.billing_cycles%rowtype;
  v_inserted int;
begin
  insert into public.webhook_events (provider, event_id, event_type, payload)
  values ('razorpay', p_event_id, p_event_type, p_payload)
  on conflict (provider, event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return 'duplicate'; end if;

  select * into v_cycle from public.billing_cycles where id = p_cycle_id;
  if not found then
    update public.webhook_events set processed_at = now(), error = 'unknown_cycle' where provider = 'razorpay' and event_id = p_event_id;
    return 'unknown_cycle';
  end if;

  insert into public.payments (billing_cycle_id, razorpay_payment_id, razorpay_order_id, amount_paise, method, status, raw_payload, captured_at)
  values (p_cycle_id, p_payment_id, p_order_id, p_amount_paise, p_method, 'captured', p_payload, now())
  on conflict (razorpay_payment_id) do nothing;

  if p_amount_paise < public.cycle_payable_paise(v_cycle) then
    update public.webhook_events set processed_at = now(), error = 'amount_mismatch' where provider = 'razorpay' and event_id = p_event_id;
    return 'amount_mismatch';
  end if;

  perform public.apply_cycle_payment(p_cycle_id);
  update public.webhook_events set processed_at = now() where provider = 'razorpay' and event_id = p_event_id;
  return 'processed';
end;
$$;
revoke execute on function public.record_razorpay_payment(text, text, uuid, text, text, int, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_razorpay_payment(text, text, uuid, text, text, int, text, jsonb) to service_role;

-- Staff records a payment received outside Razorpay (cash / direct UPI) with a reference.
create or replace function public.record_manual_payment(p_cycle_id uuid, p_amount_paise int, p_method text, p_reference text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_amount_paise is null or p_amount_paise <= 0 or coalesce(btrim(p_reference), '') = '' then
    raise exception 'invalid_payment' using errcode = '22023';
  end if;
  insert into public.payments (billing_cycle_id, razorpay_payment_id, amount_paise, method, status, raw_payload, captured_at)
  values (p_cycle_id, 'manual_' || left(btrim(p_reference), 60), p_amount_paise, coalesce(nullif(p_method, ''), 'manual'), 'captured',
          jsonb_build_object('recorded_by', (select auth.uid()), 'manual', true), now());
  perform public.apply_cycle_payment(p_cycle_id);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'manual_payment_recorded', 'billing_cycle', p_cycle_id, jsonb_build_object('amount_paise', p_amount_paise, 'method', p_method));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'create_next_cycle(uuid)', 'staff_create_enrollment(uuid, uuid, int, int, numeric, jsonb, date, jsonb)',
    'record_manual_payment(uuid, int, text, text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
