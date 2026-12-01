-- =============================================================================
-- Matching, offers and demos (M4).
-- Teachers and parents read offer/demo details only through these functions, so they get
-- exactly the fields they need (e.g. the address only after the teacher accepts).
-- =============================================================================

alter table public.demos add column baseline jsonb not null default '[]'::jsonb;

-- Teacher accepts or declines an offer sent by the admin.
create or replace function public.respond_to_offer(p_offer_id uuid, p_accept boolean, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher uuid := public.current_teacher_id();
  v_offer public.offers%rowtype;
begin
  if v_teacher is null or not exists (select 1 from public.teachers t where t.id = v_teacher and t.status = 'approved') then
    raise exception 'Only approved teachers can respond to offers' using errcode = '42501';
  end if;
  select * into v_offer from public.offers where id = p_offer_id and teacher_id = v_teacher for update;
  if not found then
    raise exception 'offer_not_found' using errcode = '22023';
  end if;
  if v_offer.status <> 'sent' then
    return v_offer.status; -- idempotent: already answered
  end if;
  if v_offer.expires_at is not null and v_offer.expires_at < now() then
    update public.offers set status = 'expired' where id = p_offer_id;
    return 'expired';
  end if;

  if p_accept then
    update public.offers set status = 'accepted', responded_at = now() where id = p_offer_id;
    update public.requests set status = 'matched' where id = v_offer.request_id and status = 'new';
    return 'accepted';
  end if;
  update public.offers
  set status = 'declined', responded_at = now(), decline_reason = nullif(left(btrim(coalesce(p_reason, '')), 300), '')
  where id = p_offer_id;
  return 'declined';
end;
$$;

-- Offers for the logged-in teacher: child first name, class, board, subjects, area, preferred times.
-- No phone and no address.
create or replace function public.teacher_offers()
returns table (
  offer_id uuid, status text, sent_at timestamptz, request_id uuid, child_first_name text, class text, board text,
  subjects text[], locality text, preferred_slots jsonb
)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.status, o.sent_at, r.id, s.first_name, s.class, s.board, r.subjects, r.locality, r.preferred_slots
  from public.offers o
  join public.requests r on r.id = o.request_id
  left join public.students s on s.id = r.student_id
  where o.teacher_id = public.current_teacher_id()
    and o.status in ('sent', 'accepted')
  order by o.sent_at desc
  limit 50
$$;

-- Demos for the logged-in teacher. The home address is included only when the teacher has
-- accepted the offer for that request (they need it to reach the demo).
create or replace function public.teacher_demos()
returns table (
  demo_id uuid, scheduled_at timestamptz, outcome text, child_first_name text, class text, board text,
  subjects text[], locality text, address text
)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.scheduled_at, d.outcome, s.first_name, s.class, s.board, r.subjects, r.locality,
    case when exists (
      select 1 from public.offers o
      where o.request_id = d.request_id and o.teacher_id = d.teacher_id and o.status = 'accepted'
    ) then pa.address end
  from public.demos d
  join public.requests r on r.id = d.request_id
  join public.parents pa on pa.id = r.parent_id
  left join public.students s on s.id = r.student_id
  where d.teacher_id = public.current_teacher_id()
    and d.scheduled_at > now() - interval '2 days'
  order by d.scheduled_at
  limit 20
$$;

-- Demo cards for the logged-in parent: the matched teacher's public profile and the slot.
create or replace function public.parent_demo_cards()
returns table (
  demo_id uuid, request_id uuid, scheduled_at timestamptz, outcome text, child_first_name text,
  teacher_id uuid, teacher_name text, qualification text, experience_years int, rating_avg numeric,
  rating_count int, has_photo boolean, police_verified boolean
)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.request_id, d.scheduled_at, d.outcome, s.first_name,
    t.id, p.full_name, t.qualification, t.experience_years, t.rating_avg, t.rating_count,
    t.photo_path is not null, t.police_verified
  from public.demos d
  join public.requests r on r.id = d.request_id
  left join public.students s on s.id = r.student_id
  join public.teachers t on t.id = d.teacher_id
  join public.profiles p on p.id = t.profile_id
  where r.parent_id = public.current_parent_id()
  order by d.scheduled_at desc
  limit 20
$$;

-- May the logged-in user see this teacher's photo? (staff, the teacher, or a parent with a demo/assignment)
create or replace function public.can_view_teacher_photo(p_teacher_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.is_staff(), false)
    or coalesce(p_teacher_id = public.current_teacher_id(), false)
    or exists (
      select 1 from public.demos d join public.requests r on r.id = d.request_id
      where d.teacher_id = p_teacher_id and r.parent_id = public.current_parent_id()
    )
    or exists (
      select 1 from public.assignments a join public.students s on s.id = a.student_id
      where a.teacher_id = p_teacher_id and s.parent_id = public.current_parent_id()
    )
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'respond_to_offer(uuid, boolean, text)', 'teacher_offers()', 'teacher_demos()',
    'parent_demo_cards()', 'can_view_teacher_photo(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
