begin;

-- Successful imports continue consuming monthly quota after their ledger row is deleted.
create or replace function public.enforce_sms_import_free_tier_quotas()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_capture_method text;
  v_month_start timestamptz;
  v_has_paid_access boolean := false;
  v_used_total integer := 0;
  v_used_automatic integer := 0;
begin
  if new.parsed is not null and new.parsed ? 'captureMethod' then
    v_capture_method := new.parsed->>'captureMethod';
    if v_capture_method is null or v_capture_method not in ('manual', 'automatic') then
      raise exception using
        errcode = 'P0001',
        message = 'invalid_sms_import_capture_method';
    end if;
    new.parsed := new.parsed - 'captureMethod';
  else
    v_capture_method := coalesce(new.capture_method, 'manual');
  end if;

  if v_capture_method not in ('manual', 'automatic') then
    raise exception using
      errcode = 'P0001',
      message = 'invalid_sms_import_capture_method';
  end if;
  new.capture_method := v_capture_method;

  -- Parse failures, skipped messages, review-only items, and reversals do not
  -- consume a free import. Successful imports remain counted after ledger deletion.
  if new.parse_status <> 'processing' or new.event_type = 'reversal' then
    return new;
  end if;

  new.attempt_started_at := coalesce(new.attempt_started_at, now());

  -- Let existing dedupe records reach the importer so it can return the usual
  -- duplicate result even when the user has used this month's allowance.
  if tg_op = 'INSERT' and exists (
    select 1
    from public.sms_import_logs existing
    where existing.user_id = new.user_id
      and (
        existing.dedupe_key = new.dedupe_key
        or (new.client_import_id is not null and existing.client_import_id = new.client_import_id)
        or (new.receipt_id is not null and existing.provider = new.provider and existing.receipt_id = new.receipt_id)
        or (new.fallback_hmac is not null and existing.fallback_hmac = new.fallback_hmac)
      )
  ) then
    return new;
  end if;

  -- Serialize per-user quota checks. The in-flight processing row itself is
  -- counted below, so a second device cannot claim the same remaining slot.
  perform pg_advisory_xact_lock(
    hashtextextended('sms-import-quota:' || new.user_id::text, 0)
  );

  -- Recheck dedupe after the lock because another concurrent import may have
  -- committed the same record while this request waited.
  if tg_op = 'INSERT' and exists (
    select 1
    from public.sms_import_logs existing
    where existing.user_id = new.user_id
      and (
        existing.dedupe_key = new.dedupe_key
        or (new.client_import_id is not null and existing.client_import_id = new.client_import_id)
        or (new.receipt_id is not null and existing.provider = new.provider and existing.receipt_id = new.receipt_id)
        or (new.fallback_hmac is not null and existing.fallback_hmac = new.fallback_hmac)
      )
  ) then
    return new;
  end if;

  select exists (
    select 1
    from public.subscriptions subscription
    where subscription.user_id = new.user_id
      and subscription.plan in ('budget', 'sme')
      and (
        subscription.status = 'active'
        or (subscription.status = 'trial' and subscription.trial_ends_at > now())
        or (subscription.status = 'grace_period' and subscription.grace_period_end > now())
      )
  ) into v_has_paid_access;

  if v_has_paid_access then
    return new;
  end if;

  -- Ghana uses UTC year-round, so the UTC calendar month is the account month.
  v_month_start := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';

  select
    count(*)::integer,
    count(*) filter (where logs.capture_method = 'automatic')::integer
  into v_used_total, v_used_automatic
  from public.sms_import_logs logs
  where logs.user_id = new.user_id
    and logs.id <> new.id
    and coalesce(logs.attempt_started_at, logs.created_at) >= v_month_start
    and (
      (
        logs.parse_status in ('parsed', 'reversed', 'deleted')
        and logs.event_type is distinct from 'reversal'
      )
      or (
        logs.parse_status = 'processing'
        and coalesce(logs.attempt_started_at, logs.created_at) >= now() - interval '15 minutes'
      )
    );

  if v_used_total >= 20 then
    raise exception using
      errcode = 'P0001',
      message = 'sms_import_total_limit_exceeded';
  end if;

  if v_capture_method = 'automatic' and v_used_automatic >= 10 then
    raise exception using
      errcode = 'P0001',
      message = 'sms_import_automatic_limit_exceeded';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_sms_import_free_tier_quotas() from public, anon, authenticated;
grant execute on function public.enforce_sms_import_free_tier_quotas() to service_role;

-- A parsed import log must reference its created budget transaction. When that
-- transaction is deliberately deleted, preserve the import outcome while
-- moving the parse state out of `parsed` before the FK's SET NULL is checked.
create or replace function public.mark_sms_import_log_transaction_deleted()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.parse_status = 'parsed'
     and new.parse_status = 'parsed'
     and old.budget_transaction_id is not null
     and new.budget_transaction_id is null then
    new.parse_status := 'deleted';
  end if;
  return new;
end;
$$;
revoke all on function public.mark_sms_import_log_transaction_deleted()
  from public, anon, authenticated, service_role;

drop trigger if exists sms_import_log_transaction_deleted_status
  on public.sms_import_logs;
create trigger sms_import_log_transaction_deleted_status
  before update of budget_transaction_id on public.sms_import_logs
  for each row
  when (old.parse_status = 'parsed'
    and new.parse_status = 'parsed'
    and old.budget_transaction_id is not null
    and new.budget_transaction_id is null)
  execute function public.mark_sms_import_log_transaction_deleted();

comment on function public.mark_sms_import_log_transaction_deleted() is
  'Marks a parsed SMS import log deleted when its linked budget transaction is removed, preserving the original terminal outcome.';

commit;
