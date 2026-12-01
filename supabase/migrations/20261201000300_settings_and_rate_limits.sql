-- =============================================================================
-- Default business settings (PROJECT_SPEC.md Section 3), catalog defaults,
-- and the OTP / login rate limiter.
-- All values are editable later from the admin Settings screen (or SQL editor).
-- =============================================================================

insert into public.app_settings (key, value, description, is_public, needs_legal_review) values
  ('commission_pct',            '15',    'Company share of each fee (%). Overridable per assignment.', false, false),
  ('demo_free',                 'true',  'First demo class is free.', true, false),
  ('guarantee_days',            '14',    'Replacement or refund window from first paid session (days).', true, true),
  ('late_threshold_min',        '10',    'Teacher later than this after scheduled start is "late" (minutes).', false, false),
  ('no_show_alert_min',         '30',    'Alert if a session is unmarked this long after start (minutes).', false, false),
  ('auto_confirm_hours',        '48',    'Session auto-confirms after this unless disputed (hours).', false, false),
  ('fee_reminder_days_before',  '3',     'Days before cycle end to remind the parent.', false, false),
  ('marks_drop_alert_pct',      '15',    'Alert if monthly score drops by at least this much (%).', false, false),
  ('homework_low_pct',          '50',    'Alert if homework completion is below this two weeks in a row (%).', false, false),
  ('max_students_per_teacher',  '6',     'Soft cap used by matching.', false, false),
  ('reschedule_notice_hours',   '6',     'Cancellation with at least this notice is rescheduled, not counted (hours).', false, false),
  ('tax_rate_pct',              '0',     '[CONFIRM WITH CA/LAWYER] Tax applied to receipts only if set (%).', false, true),
  ('kpi_demo_to_paid_target',   '50',    'KPI target: demo to paid conversion (%).', false, false),
  ('kpi_month2_renewal_target', '60',    'KPI target: month-2 renewal rate (%).', false, false),
  ('new_teacher_weekly_payout', 'true',  'Pay new teachers weekly for their first weeks.', false, false),
  ('new_teacher_weekly_payout_weeks', '4', 'Number of weeks a new teacher is paid weekly.', false, false),
  ('consent_version',           '"v0-draft"', '[CONFIRM WITH CA/LAWYER] Current parent consent text version.', true, true),
  ('teacher_agreement_version', '"v0-draft"', '[CONFIRM WITH CA/LAWYER] Current Teacher Agreement version.', true, true),
  ('otp_window_min',            '10',    'Rate-limit window for OTP sends/verifies (minutes).', false, false),
  ('otp_send_max',              '3',     'Max OTP sends per phone per window.', false, false),
  ('otp_ip_send_max',           '3',     'Max OTP sends per IP per window. Raise if many users share mobile-carrier IPs.', false, false),
  ('otp_verify_max',            '5',     'Max wrong OTP entries per phone per window.', false, false),
  ('otp_ip_verify_max',         '20',    'Max OTP verify attempts per IP per window.', false, false),
  ('admin_login_max',           '5',     'Max failed staff logins per email per window.', false, false),
  ('admin_login_ip_max',        '10',    'Max staff login attempts per IP per window.', false, false),
  ('supported_classes', '[
      {"code":"1","hi":"कक्षा 1","en":"Class 1"},{"code":"2","hi":"कक्षा 2","en":"Class 2"},
      {"code":"3","hi":"कक्षा 3","en":"Class 3"},{"code":"4","hi":"कक्षा 4","en":"Class 4"},
      {"code":"5","hi":"कक्षा 5","en":"Class 5"},{"code":"6","hi":"कक्षा 6","en":"Class 6"},
      {"code":"7","hi":"कक्षा 7","en":"Class 7"},{"code":"8","hi":"कक्षा 8","en":"Class 8"},
      {"code":"9","hi":"कक्षा 9","en":"Class 9"},{"code":"10","hi":"कक्षा 10","en":"Class 10"}
    ]', 'Classes offered (code + labels).', true, false),
  ('supported_boards', '[
      {"code":"CBSE","hi":"CBSE","en":"CBSE"},
      {"code":"ICSE","hi":"ICSE","en":"ICSE"},
      {"code":"UP","hi":"यूपी बोर्ड","en":"UP Board"}
    ]', 'Boards offered (code + labels).', true, false),
  ('supported_subjects', '[
      {"code":"all","hi":"सभी विषय","en":"All subjects"},
      {"code":"maths","hi":"गणित","en":"Maths"},
      {"code":"science","hi":"विज्ञान","en":"Science"},
      {"code":"english","hi":"अंग्रेज़ी","en":"English"},
      {"code":"hindi","hi":"हिंदी","en":"Hindi"},
      {"code":"sst","hi":"सामाजिक विज्ञान","en":"Social Science"},
      {"code":"sanskrit","hi":"संस्कृत","en":"Sanskrit"},
      {"code":"computer","hi":"कंप्यूटर","en":"Computer"}
    ]', 'Subjects offered (code + labels).', true, false),
  ('budget_bands', '[
      {"code":"upto_2000","min_paise":0,"max_paise":200000},
      {"code":"2000_3500","min_paise":200000,"max_paise":350000},
      {"code":"3500_5000","min_paise":350000,"max_paise":500000},
      {"code":"5000_plus","min_paise":500000,"max_paise":null}
    ]', 'Monthly budget bands shown on the request form (paise).', true, false);

-- Starting list of Varanasi localities (pincodes left blank on purpose; add verified ones in Settings).
insert into public.localities (name_en, name_hi, sort_order) values
  ('Lanka', 'लंका', 10),
  ('Assi', 'अस्सी', 20),
  ('Bhelupur', 'भेलूपुर', 30),
  ('Sigra', 'सिगरा', 40),
  ('Mahmoorganj', 'महमूरगंज', 50),
  ('Rathyatra', 'रथयात्रा', 60),
  ('Kamachha', 'कमच्छा', 70),
  ('Godowlia', 'गोदौलिया', 80),
  ('Lahurabir', 'लहुराबीर', 90),
  ('Maldahiya', 'मलदहिया', 100),
  ('Cantt', 'कैंट', 110),
  ('Nadesar', 'नदेसर', 120),
  ('Pandeypur', 'पांडेयपुर', 130),
  ('Shivpur', 'शिवपुर', 140),
  ('Sarnath', 'सारनाथ', 150),
  ('Pahariya', 'पहड़िया', 160),
  ('Sundarpur', 'सुंदरपुर', 170),
  ('Chitaipur', 'चितईपुर', 180),
  ('Manduadih', 'मंडुआडीह', 190),
  ('BLW (DLW)', 'बीएलडब्ल्यू (डीएलडब्ल्यू)', 200),
  ('Bhojubeer', 'भोजूबीर', 210),
  ('Other', 'अन्य', 999);

-- -----------------------------------------------------------------------------
-- Rate limiter
-- -----------------------------------------------------------------------------

create or replace function public.setting_int(p_key text, p_default int)
returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = p_key), p_default)
$$;

-- Checks the limits for p_kind and, if allowed, records the attempt.
-- Returns (attempt_id, 0) when allowed, or (null, seconds_until_retry) when blocked.
-- Successful verifies / logins (marked via otp_mark_success) do not count against the limit.
create or replace function public.otp_consume(p_kind text, p_subject_hash text, p_ip_hash text)
returns table (attempt_id uuid, retry_after_seconds int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window interval := make_interval(mins => public.setting_int('otp_window_min', 10));
  v_subject_max int;
  v_ip_max int;
  v_count int;
  v_oldest timestamptz;
  v_retry int := 0;
  v_id uuid;
begin
  case p_kind
    when 'send' then
      v_subject_max := public.setting_int('otp_send_max', 3);
      v_ip_max := public.setting_int('otp_ip_send_max', 3);
    when 'hook_send' then
      v_subject_max := public.setting_int('otp_send_max', 3);
      v_ip_max := null;
    when 'verify' then
      v_subject_max := public.setting_int('otp_verify_max', 5);
      v_ip_max := public.setting_int('otp_ip_verify_max', 20);
    when 'admin_login' then
      v_subject_max := public.setting_int('admin_login_max', 5);
      v_ip_max := public.setting_int('admin_login_ip_max', 10);
    else
      raise exception 'Unknown rate-limit kind: %', p_kind using errcode = '22023';
  end case;

  if p_subject_hash is null and p_ip_hash is null then
    raise exception 'A subject or IP hash is required' using errcode = '22023';
  end if;

  -- Serialise concurrent requests for the same subject so two parallel sends cannot both slip through.
  perform pg_advisory_xact_lock(hashtextextended(p_kind || ':' || coalesce(p_subject_hash, p_ip_hash), 0));

  if p_subject_hash is not null then
    select count(*), min(a.created_at) into v_count, v_oldest
    from public.otp_attempts a
    where a.kind = p_kind and a.subject_hash = p_subject_hash
      and a.created_at > now() - v_window and a.success is distinct from true;
    if v_count >= v_subject_max then
      v_retry := greatest(v_retry, ceil(extract(epoch from (v_oldest + v_window - now())))::int);
    end if;
  end if;

  if p_ip_hash is not null and v_ip_max is not null then
    select count(*), min(a.created_at) into v_count, v_oldest
    from public.otp_attempts a
    where a.kind = p_kind and a.ip_hash = p_ip_hash
      and a.created_at > now() - v_window and a.success is distinct from true;
    if v_count >= v_ip_max then
      v_retry := greatest(v_retry, ceil(extract(epoch from (v_oldest + v_window - now())))::int);
    end if;
  end if;

  if v_retry > 0 then
    return query select null::uuid, greatest(v_retry, 1);
    return;
  end if;

  insert into public.otp_attempts (kind, subject_hash, ip_hash)
  values (p_kind, p_subject_hash, p_ip_hash)
  returning id into v_id;

  return query select v_id, 0;
end;
$$;

create or replace function public.otp_mark_success(p_attempt_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.otp_attempts set success = true where id = p_attempt_id
$$;

-- Housekeeping: rate-limit rows are only useful for a short time. Called by a daily job (M9).
create or replace function public.otp_attempts_cleanup(p_older_than interval default interval '7 days')
returns int
language sql
security definer
set search_path = ''
as $$
  with deleted as (
    delete from public.otp_attempts where created_at < now() - p_older_than returning 1
  )
  select count(*)::int from deleted
$$;

-- Only server code (service role) may call the limiter.
revoke execute on function public.otp_consume(text, text, text) from public, anon, authenticated;
revoke execute on function public.otp_mark_success(uuid) from public, anon, authenticated;
revoke execute on function public.otp_attempts_cleanup(interval) from public, anon, authenticated;
revoke execute on function public.setting_int(text, int) from public, anon, authenticated;
grant execute on function public.otp_consume(text, text, text) to service_role;
grant execute on function public.otp_mark_success(uuid) to service_role;
grant execute on function public.otp_attempts_cleanup(interval) to service_role;
grant execute on function public.setting_int(text, int) to service_role;
