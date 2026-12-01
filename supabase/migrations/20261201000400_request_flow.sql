-- =============================================================================
-- Parent request flow (M2): one atomic function that a logged-in parent calls to
-- save their details, their child, consent and the tuition request together.
-- Also: request activity history for the admin pipeline.
-- =============================================================================

create table public.request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('created', 'status_changed', 'note', 'contacted')),
  from_status text,
  to_status text,
  note text check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index request_events_request_idx on public.request_events (request_id, created_at desc);
create trigger set_updated_at before update on public.request_events
  for each row execute function public.set_updated_at();

alter table public.request_events enable row level security;
grant select, insert on public.request_events to authenticated;
grant all on public.request_events to service_role;
create policy request_events_staff_select on public.request_events
  for select to authenticated using (public.is_staff());
create policy request_events_staff_insert on public.request_events
  for insert to authenticated with check (public.is_staff() and actor_id = (select auth.uid()));

-- Status changes are recorded automatically, whoever makes them.
create or replace function public.log_request_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    insert into public.request_events (request_id, actor_id, kind, from_status, to_status)
    values (new.id, (select auth.uid()), 'status_changed', old.status, new.status);
  end if;
  return new;
end;
$$;

create trigger log_request_status_change
  after update of status on public.requests
  for each row execute function public.log_request_status_change();

-- Helper: is p_code one of the codes in a list-type setting?
create or replace function public.setting_has_code(p_key text, p_code text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.app_settings s, jsonb_array_elements(s.value) item
    where s.key = p_key and item ->> 'code' = p_code
  )
$$;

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
  p_ip_hash text default null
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

  -- Validation (the server also validates with zod; this is the last line of defence).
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

  select l.name_en into v_locality_name from public.localities l where l.id = p_locality_id and l.is_active;
  if v_locality_name is null then
    raise exception 'invalid_locality' using errcode = '22023';
  end if;
  p_locality_text := nullif(left(btrim(coalesce(p_locality_text, '')), 120), '');

  -- Spam guard: at most 5 requests per parent per day.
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
    set locality_id = excluded.locality_id, locality = excluded.locality
  returning id into v_parent_id;

  -- Reuse the child if this parent already added one with the same name.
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

  insert into public.requests (parent_id, student_id, subjects, preferred_slots, budget_band, locality_id, locality, utm)
  values (
    v_parent_id, v_student_id, p_subjects, to_jsonb(p_preferred_slots), p_budget_band,
    p_locality_id, coalesce(p_locality_text, v_locality_name),
    coalesce(p_utm, '{}'::jsonb)
  )
  returning id into v_request_id;

  insert into public.request_events (request_id, actor_id, kind, to_status)
  values (v_request_id, v_uid, 'created', 'new');

  return v_request_id;
end;
$$;

revoke execute on function public.submit_tuition_request(text, text, text, text, text[], uuid, text, text[], text, text, boolean, jsonb, text)
  from public, anon;
grant execute on function public.submit_tuition_request(text, text, text, text, text[], uuid, text, text[], text, text, boolean, jsonb, text)
  to authenticated, service_role;
revoke execute on function public.setting_has_code(text, text) from public, anon, authenticated;
grant execute on function public.setting_has_code(text, text) to service_role;
