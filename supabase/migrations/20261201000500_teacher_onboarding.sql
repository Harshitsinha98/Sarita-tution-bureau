-- =============================================================================
-- Teacher onboarding (M3): application function, private document bucket.
-- =============================================================================

-- Private bucket for teacher photos and documents. Files are only ever served through
-- short-lived signed URLs created by server code (service role). No storage policies are
-- added, so browsers cannot list or read objects directly.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
     and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('teacher-docs', 'teacher-docs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
    on conflict (id) do nothing;
  end if;
end;
$$;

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
  v_teacher_id uuid;
  v_item text;
  v_ref jsonb;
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
  if cardinality(p_subjects) not between 1 and 8 or cardinality(p_classes) not between 1 and 12
     or cardinality(p_boards) not between 1 and 5 or cardinality(p_localities) not between 1 and 30 then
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
    rate_expected_paise, bank_or_upi_encrypted, bank_or_upi_last4, status, agreement_version, agreement_accepted_at
  ) values (
    v_uid, btrim(p_qualification), p_experience_years, p_subjects, p_classes, p_boards, p_localities, p_availability,
    p_rate_expected_paise, p_bank_encrypted, nullif(p_bank_last4, ''), 'applied', p_agreement_version, now()
  )
  on conflict (profile_id) do update set
    qualification = excluded.qualification, experience_years = excluded.experience_years,
    subjects = excluded.subjects, classes = excluded.classes, boards = excluded.boards,
    localities = excluded.localities, availability = excluded.availability,
    rate_expected_paise = excluded.rate_expected_paise, bank_or_upi_encrypted = excluded.bank_or_upi_encrypted,
    bank_or_upi_last4 = excluded.bank_or_upi_last4, status = 'applied', status_reason = null,
    agreement_version = excluded.agreement_version, agreement_accepted_at = now()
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

revoke execute on function public.submit_teacher_application(text, text, int, text[], text[], text[], text[], jsonb, int, text, text, jsonb, text, text)
  from public, anon;
grant execute on function public.submit_teacher_application(text, text, int, text[], text[], text[], text[], jsonb, int, text, text, jsonb, text, text)
  to authenticated, service_role;
