-- =============================================================================
-- Jobs, payouts and reports support (M8/M9).
-- =============================================================================

-- Which payout a session was paid in (set when the admin marks the payout paid).
alter table public.payouts add column session_ids uuid[] not null default '{}';
alter table public.payouts add column details jsonb not null default '{}'::jsonb;
alter table public.payouts add column period_kind text not null default 'monthly' check (period_kind in ('monthly', 'weekly'));
alter table public.sessions add column payout_id uuid references public.payouts (id) on delete set null;
create index sessions_payout_idx on public.sessions (payout_id) where payout_id is null and payout_eligible;

-- Marks a payout paid with the bank/UPI reference and links its sessions. Staff only.
create or replace function public.mark_payout_paid(p_payout_id uuid, p_utr text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.payouts%rowtype;
begin
  if not coalesce(public.is_staff(), false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(btrim(p_utr), '') !~ '^[A-Za-z0-9-]{6,40}$' then
    raise exception 'invalid_utr' using errcode = '22023';
  end if;
  select * into v_p from public.payouts where id = p_payout_id for update;
  if not found then raise exception 'payout_not_found' using errcode = '22023'; end if;
  if v_p.status = 'paid' then return; end if;
  update public.payouts set status = 'paid', utr = btrim(p_utr), paid_at = now(), paid_by = (select auth.uid()) where id = p_payout_id;
  update public.sessions set payout_id = p_payout_id where id = any (v_p.session_ids) and payout_id is null;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'payout_marked_paid', 'payout', p_payout_id, jsonb_build_object('net_paise', v_p.net_paise));
end;
$$;
revoke execute on function public.mark_payout_paid(uuid, text) from public, anon;
grant execute on function public.mark_payout_paid(uuid, text) to authenticated, service_role;

-- Ad spend per month for the KPI page (admin-entered), stored as a setting-like row.
insert into public.app_settings (key, value, description) values
  ('monthly_report_auto_send', 'true', 'Queue report cards to parents automatically on the 1st.'),
  ('ad_spend', '{}', 'Monthly ad spend in paise, by month ("2026-12": 500000). Entered on the KPI page.')
on conflict (key) do nothing;
