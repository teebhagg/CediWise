begin;

create table if not exists public.sme_receipt_ocr_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  quota_tier text not null check (quota_tier in ('paid', 'trial')),
  status text not null default 'reserved' check (status in ('reserved', 'succeeded', 'failed')),
  created_at timestamptz not null default now()
);
alter table public.sme_receipt_ocr_usage
  drop constraint if exists sme_receipt_ocr_usage_status_check;
alter table public.sme_receipt_ocr_usage
  add constraint sme_receipt_ocr_usage_status_check
  check (status in ('reserved', 'succeeded', 'failed'));

create index if not exists sme_receipt_ocr_usage_owner_created_idx
  on public.sme_receipt_ocr_usage (user_id, created_at desc);

alter table public.sme_receipt_ocr_usage enable row level security;
revoke all on public.sme_receipt_ocr_usage from public, anon, authenticated;
grant select, insert, update, delete on public.sme_receipt_ocr_usage to service_role;
drop policy if exists "Users can read their SME receipt OCR usage" on public.sme_receipt_ocr_usage;

create table if not exists public.sme_receipt_ocr_provider_daily_usage (
  usage_date date primary key,
  attempt_count integer not null default 0 check (attempt_count >= 0)
);
alter table public.sme_receipt_ocr_provider_daily_usage enable row level security;
revoke all on public.sme_receipt_ocr_provider_daily_usage from public, anon, authenticated;
grant select, insert, update, delete on public.sme_receipt_ocr_provider_daily_usage to service_role;

drop function if exists public.sme_reserve_receipt_ocr_quota();
drop function if exists public.sme_settle_receipt_ocr_quota(uuid, boolean);

create or replace function public.sme_reserve_receipt_ocr_quota(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier text := 'trial';
  v_month_start timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Africa/Accra') at time zone 'Africa/Accra';
  v_month_used integer := 0;
  v_day_used integer := 0;
  v_lifetime_used integer := 0;
  v_reservation_id uuid;
begin
  if auth.role() <> 'service_role' or p_user_id is null then
    raise exception using errcode = '42501', message = 'unauthorized';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sme-receipt-ocr-quota:' || p_user_id::text, 0));

  if exists (
    select 1 from public.subscriptions subscription
    where subscription.user_id = p_user_id
      and subscription.plan = 'sme'
      and (
        subscription.status = 'active'
        or (subscription.status = 'grace_period' and subscription.grace_period_end > now())
      )
  ) then
    v_tier := 'paid';
  elsif exists (
    select 1 from public.subscriptions subscription
    where subscription.user_id = p_user_id
      and subscription.plan = 'sme'
      and subscription.status = 'trial'
      and subscription.trial_ends_at > now()
  ) then
    v_tier := 'trial';
  else
    raise exception using errcode = 'P0001', message = 'receipt_ocr_not_available';
  end if;

  select
    count(*) filter (where created_at >= v_month_start)::integer,
    count(*) filter (
      where created_at >= v_day_start and created_at < v_day_start + interval '1 day'
    )::integer,
    count(*)::integer
  into v_month_used, v_day_used, v_lifetime_used
  from public.sme_receipt_ocr_usage
  where user_id = p_user_id
    and (
      status in ('succeeded', 'failed')
      or (status = 'reserved' and created_at >= now() - interval '5 minutes')
    )
    and ((v_tier = 'paid' and quota_tier = 'paid') or v_tier = 'trial');
  v_lifetime_used := (
    select count(*)::integer from public.sme_receipt_ocr_usage
    where user_id = p_user_id
      and status in ('succeeded', 'failed')
  ) + (
    select count(*)::integer from public.sme_receipt_ocr_usage
    where user_id = p_user_id and status = 'reserved'
      and created_at >= now() - interval '5 minutes'
  );

  if v_tier = 'paid' and v_month_used >= 30 then
    raise exception using errcode = 'P0001', message = 'receipt_ocr_monthly_limit_exceeded';
  end if;
  if v_tier = 'paid' and v_day_used >= 5 then
    raise exception using errcode = 'P0001', message = 'receipt_ocr_daily_limit_exceeded';
  end if;
  if v_tier = 'trial' and v_lifetime_used >= 10 then
    raise exception using errcode = 'P0001', message = 'receipt_ocr_lifetime_limit_exceeded';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sme-receipt-ocr-provider-daily:' || v_day_start::text, 0));
  delete from public.sme_receipt_ocr_provider_daily_usage
  where usage_date < (now() at time zone 'UTC')::date - 30;
  insert into public.sme_receipt_ocr_provider_daily_usage (usage_date, attempt_count)
  values ((now() at time zone 'UTC')::date, 1)
  on conflict (usage_date) do update
    set attempt_count = public.sme_receipt_ocr_provider_daily_usage.attempt_count + 1
    where public.sme_receipt_ocr_provider_daily_usage.attempt_count < 450;
  if not found then
    raise exception using errcode = 'P0001', message = 'receipt_ocr_provider_daily_limit_exceeded';
  end if;

  insert into public.sme_receipt_ocr_usage (user_id, quota_tier)
  values (p_user_id, v_tier)
  returning id into v_reservation_id;

  return jsonb_build_object(
    'reservation_id', v_reservation_id,
    'quota_tier', v_tier,
    'monthly_limit', case when v_tier = 'paid' then 30 else null end,
    'daily_limit', case when v_tier = 'paid' then 5 else null end,
    'lifetime_limit', case when v_tier = 'trial' then 10 else null end
  );
end;
$$;

create or replace function public.sme_settle_receipt_ocr_quota(p_user_id uuid, p_reservation_id uuid, p_succeeded boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows integer;
begin
  if auth.role() <> 'service_role' or p_user_id is null or p_reservation_id is null or p_succeeded is null then
    raise exception using errcode = '42501', message = 'unauthorized';
  end if;

  update public.sme_receipt_ocr_usage
  set status = case when p_succeeded then 'succeeded' else 'failed' end
  where id = p_reservation_id and user_id = p_user_id and status = 'reserved';
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.sme_reserve_receipt_ocr_quota(uuid) from public, anon, authenticated;
revoke all on function public.sme_settle_receipt_ocr_quota(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.sme_reserve_receipt_ocr_quota(uuid) to service_role;
grant execute on function public.sme_settle_receipt_ocr_quota(uuid, uuid, boolean) to service_role;

comment on table public.sme_receipt_ocr_usage is
  'Successful OCR.Space receipt scans and short-lived reservations used for server-enforced per-user quotas.';

commit;
