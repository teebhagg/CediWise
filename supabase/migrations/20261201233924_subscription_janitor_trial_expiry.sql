alter table public.subscription_janitor_runs
  add column cancellation_candidate_count integer not null default 0 check (cancellation_candidate_count >= 0),
  add column cancellation_applied_count integer not null default 0 check (cancellation_applied_count >= 0),
  add column cancellation_failure_count integer not null default 0 check (cancellation_failure_count >= 0),
  add column trial_expiry_candidate_count integer not null default 0 check (trial_expiry_candidate_count >= 0),
  add column trial_expired_count integer not null default 0 check (trial_expired_count >= 0),
  add column trial_stacked_activated_count integer not null default 0 check (trial_stacked_activated_count >= 0),
  add column trial_payment_review_count integer not null default 0 check (trial_payment_review_count >= 0),
  add column trial_expiry_failure_count integer not null default 0 check (trial_expiry_failure_count >= 0);

create table public.subscription_payment_events (
  id uuid primary key default gen_random_uuid(),
  provider_event_key text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  reference text,
  event_type text not null check (event_type in (
    'charge.success', 'invoice.payment_failed', 'refund.pending', 'refund.processing', 'refund.processed', 'refund.failed',
    'charge.dispute.create', 'charge.dispute.remind', 'charge.dispute.resolve'
  )),
  provider_status text,
  amount_pesewas integer check (amount_pesewas is null or amount_pesewas >= 0),
  currency text,
  provider_created_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.subscription_payment_events enable row level security;
revoke all on public.subscription_payment_events from public, anon, authenticated;
grant select on public.subscription_payment_events to authenticated;
grant all on public.subscription_payment_events to service_role;
create policy subscription_payment_events_select_own
  on public.subscription_payment_events for select to authenticated
  using (auth.uid() = user_id);
create index subscription_payment_events_user_created_idx
  on public.subscription_payment_events(user_id, created_at desc);
create index subscription_payment_events_reference_idx
  on public.subscription_payment_events(reference);

create table public.subscription_paid_periods (
  reference text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_key text not null check (plan_key in ('budget_monthly', 'budget_quarterly', 'sme_monthly', 'sme_quarterly')),
  billing_cycle text not null check (billing_cycle in ('monthly', 'quarterly')),
  period_start timestamptz not null,
  period_end timestamptz not null,
  verified_at timestamptz not null default now(),
  source text not null check (source in ('checkout_intent', 'momo_attempt', 'recurring_charge', 'momo_status')),
  constraint subscription_paid_periods_ordered check (period_end > period_start)
);
alter table public.subscription_paid_periods enable row level security;
revoke all on public.subscription_paid_periods from public, anon, authenticated;
grant all on public.subscription_paid_periods to service_role;
create policy subscription_paid_periods_service_role
  on public.subscription_paid_periods for all to service_role
  using (true) with check (true);
create index subscription_paid_periods_user_idx
  on public.subscription_paid_periods(user_id, period_end desc);

create table public.paystack_recurring_bindings (
  subscription_code text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  initial_reference text not null unique,
  created_at timestamptz not null default now()
);
alter table public.paystack_recurring_bindings enable row level security;
revoke all on public.paystack_recurring_bindings from public, anon, authenticated;
grant all on public.paystack_recurring_bindings to service_role;
create policy paystack_recurring_bindings_service_role
  on public.paystack_recurring_bindings for all to service_role
  using (true) with check (true);

-- A user may have only one live, unconsumed server quote. Expired quotes are
-- released by expiry without marking their payment reference consumed. A
-- provider-confirmed on-time charge may still arrive after the TTL and apply.
alter table public.paystack_checkout_intents
  add column released_at timestamptz;
update public.paystack_checkout_intents
set released_at = now()
where consumed_at is null and released_at is null and expires_at <= now();
do $$
begin
  if exists (
    select 1 from public.paystack_checkout_intents
    where consumed_at is null and released_at is null
    group by user_id
    having count(*) > 1
  ) then
    raise exception 'Wait for existing checkout references to expire before applying the single-live-quote constraint';
  end if;
end;
$$;
create unique index paystack_checkout_intents_one_unconsumed_per_user_idx
  on public.paystack_checkout_intents(user_id)
  where consumed_at is null and released_at is null;
do $$
begin
  if exists (
    select 1 from public.momo_charge_attempts
    where status = 'pending'
    group by user_id
    having count(*) > 1
  ) then
    raise exception 'Resolve existing multiple pending MoMo attempts per user before applying the single-pending-attempt constraint';
  end if;
end;
$$;
create unique index momo_charge_attempts_one_pending_user_idx
  on public.momo_charge_attempts(user_id)
  where status = 'pending';

create table public.subscription_trial_payment_reviews (
  user_id uuid primary key references auth.users(id) on delete cascade,
  trial_ends_at timestamptz not null,
  pending_tier text not null check (pending_tier in ('budget', 'sme')),
  billing_cycle text check (billing_cycle is null or billing_cycle in ('monthly', 'quarterly')),
  reason text not null check (reason in ('missing_or_non_contiguous_payment_evidence', 'mixed_tier_payment_periods')),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.subscription_trial_payment_reviews enable row level security;
revoke all on public.subscription_trial_payment_reviews from public, anon, authenticated;
grant all on public.subscription_trial_payment_reviews to service_role;
create policy subscription_trial_payment_reviews_service_role
  on public.subscription_trial_payment_reviews for all to service_role
  using (true) with check (true);
create index subscription_trial_payment_reviews_open_idx
  on public.subscription_trial_payment_reviews(created_at)
  where status = 'open';

create table public.subscription_checkout_reservations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reference text not null unique,
  channel text not null check (channel in ('card', 'momo')),
  plan_key text not null check (plan_key in ('budget_monthly', 'budget_quarterly', 'sme_monthly', 'sme_quarterly')),
  status text not null default 'reserved' check (status in ('reserved', 'applied', 'released')),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.subscription_checkout_reservations enable row level security;
revoke all on public.subscription_checkout_reservations from public, anon, authenticated;
grant all on public.subscription_checkout_reservations to service_role;
create policy subscription_checkout_reservations_service_role
  on public.subscription_checkout_reservations for all to service_role
  using (true) with check (true);

create or replace function public.reserve_subscription_checkout(
  p_user_id uuid,
  p_reference text,
  p_channel text,
  p_plan_key text,
  p_expires_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  current_subscription public.subscriptions%rowtype;
  existing_reservation public.subscription_checkout_reservations%rowtype;
  claimed_user uuid;
begin
  if p_user_id is null or coalesce(p_reference, '') = ''
    or p_channel not in ('card', 'momo')
    or p_plan_key not in ('budget_monthly', 'budget_quarterly', 'sme_monthly', 'sme_quarterly')
    or p_expires_at <= now() or p_expires_at > now() + interval '1 hour'
  then
    raise exception 'invalid checkout reservation' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select s.* into current_subscription
  from public.subscriptions s where s.user_id = p_user_id for update;
  if current_subscription.status = 'trial'
    and current_subscription.pending_tier in ('budget', 'sme')
  then
    return 'trial_payment_already_scheduled';
  end if;
  if exists (
    select 1 from public.paystack_checkout_intents i
    where i.user_id = p_user_id and i.reference <> p_reference
      and i.consumed_at is null and i.released_at is null and i.expires_at > now()
  ) or exists (
    select 1 from public.momo_charge_attempts m
    where m.user_id = p_user_id and m.idempotency_key::text <> p_reference and m.status = 'pending'
  ) then
    return 'checkout_already_pending';
  end if;

  select r.* into existing_reservation
  from public.subscription_checkout_reservations r
  where r.user_id = p_user_id for update;
  if found and existing_reservation.status = 'reserved'
    and existing_reservation.expires_at > now()
    and existing_reservation.reference <> p_reference
  then
    return 'checkout_already_pending';
  end if;

  insert into public.subscription_checkout_reservations(user_id, reference, channel, plan_key, status, expires_at, updated_at)
  values (p_user_id, p_reference, p_channel, p_plan_key, 'reserved', p_expires_at, now())
  on conflict (user_id) do update set
    reference = excluded.reference,
    channel = excluded.channel,
    plan_key = excluded.plan_key,
    status = 'reserved',
    expires_at = excluded.expires_at,
    updated_at = excluded.updated_at
  where public.subscription_checkout_reservations.status <> 'reserved'
    or public.subscription_checkout_reservations.expires_at <= now()
    or public.subscription_checkout_reservations.reference = p_reference
  returning user_id into claimed_user;
  if claimed_user is null then return 'checkout_already_pending'; end if;
  return 'reserved';
end;
$$;
revoke all on function public.reserve_subscription_checkout(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.reserve_subscription_checkout(uuid, text, text, text, timestamptz)
  to service_role;

create or replace function public.release_subscription_checkout(
  p_user_id uuid,
  p_reference text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  update public.subscription_checkout_reservations
  set status = 'released', updated_at = now()
  where user_id = p_user_id and reference = p_reference and status = 'reserved'
  returning true;
$$;
revoke all on function public.release_subscription_checkout(uuid, text)
  from public, anon, authenticated;
grant execute on function public.release_subscription_checkout(uuid, text)
  to service_role;

-- This historical policy was created without a role restriction and broad
-- table grants. Subscription activity is written by trusted server functions.
drop policy if exists service_role_sub_log on public.subscription_activity_log;
revoke all on public.subscription_activity_log from public, anon, authenticated;
grant all on public.subscription_activity_log to service_role;
create policy service_role_sub_log
  on public.subscription_activity_log for all to service_role
  using (true) with check (true);

create or replace function public.log_subscription_change() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  event text;
  old_tier text;
  new_tier text;
  old_status text;
  new_status text;
begin
  old_tier := coalesce(OLD.plan, 'free');
  new_tier := coalesce(NEW.plan, 'free');
  old_status := coalesce(OLD.status, 'active');
  new_status := coalesce(NEW.status, 'active');

  if tg_op = 'INSERT' then
    if new_status = 'trial' then
      event := 'trial_started';
    elsif new_status = 'pending_payment' or (new_status = 'active' and new_tier <> 'free') then
      event := 'subscription_activated';
    else
      event := 'subscription_activated';
    end if;
  elsif tg_op = 'UPDATE' then
    if OLD.plan is not distinct from NEW.plan
      and OLD.status is not distinct from NEW.status
      and OLD.pending_tier is not distinct from NEW.pending_tier
      and OLD.billing_cycle is not distinct from NEW.billing_cycle
      and OLD.pending_billing_cycle is not distinct from NEW.pending_billing_cycle then
      return NEW;
    end if;

    if old_status = 'trial' and new_status in ('active', 'expired') then
      event := 'trial_ended';
    elsif old_tier <> new_tier and new_status = 'active' then
      event := case when public.rank_tier(new_tier) > public.rank_tier(old_tier)
        then 'tier_upgraded' else 'tier_downgraded' end;
    elsif NEW.pending_tier is not null and OLD.pending_tier is null then
      event := 'tier_stacked';
    elsif NEW.pending_tier is null and OLD.pending_tier is not null and old_tier <> new_tier then
      event := case when public.rank_tier(new_tier) < public.rank_tier(old_tier)
        then 'tier_downgraded' else 'tier_upgraded' end;
    elsif old_status <> 'expired' and new_status = 'expired' then
      event := 'subscription_cancelled';
    elsif old_status = 'expired' and new_status = 'active' then
      event := 'subscription_renewed';
    elsif old_status = 'pending_payment' and new_status = 'active' then
      event := 'subscription_activated';
    elsif old_status = 'pending_payment' and new_status = 'trial' then
      event := 'trial_started';
    elsif old_status is distinct from 'grace_period' and new_status = 'grace_period' then
      event := 'grace_period_entered';
    elsif old_status = 'grace_period' and new_status = 'active' then
      event := 'subscription_renewed';
    elsif OLD.pending_billing_cycle is null and NEW.pending_billing_cycle is not null then
      event := 'cadence_change_scheduled';
    elsif OLD.pending_billing_cycle is not null and NEW.pending_billing_cycle is null
      and OLD.billing_cycle is distinct from NEW.billing_cycle then
      event := 'cadence_change_applied';
    else
      return NEW;
    end if;
  else
    return NEW;
  end if;

  insert into public.subscription_activity_log (
    user_id, event_type, from_tier, to_tier, from_status, to_status, metadata, created_at
  ) values (
    NEW.user_id,
    event,
    case when tg_op = 'INSERT' then null else old_tier end,
    new_tier,
    case when tg_op = 'INSERT' then null else old_status end,
    new_status,
    jsonb_build_object(
      'paystack_code', NEW.paystack_subscription_code,
      'cancel_at_period_end', coalesce(NEW.cancel_at_period_end, false),
      'pending_tier', NEW.pending_tier,
      'payment_preference', NEW.payment_preference,
      'grace_period_end', NEW.grace_period_end,
      'billing_cycle', NEW.billing_cycle,
      'pending_billing_cycle', NEW.pending_billing_cycle
    ),
    now()
  );
  return NEW;
end;
$$;


-- Keep successful payment evidence and initial recurring bindings inside the same transaction as charge application.
create or replace function public.apply_paystack_subscription_charge(
  p_reference text,
  p_user_id uuid,
  p_subscription_patch jsonb,
  p_expected_snapshot jsonb default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  claimed_reference text;
  current_subscription public.subscriptions%rowtype;
  subscription_exists boolean;
  paid_period jsonb;
  recurring_binding jsonb;
  verified_binding public.paystack_recurring_bindings%rowtype;
begin
  if p_reference is null or length(btrim(p_reference)) = 0 then
    raise exception 'Paystack reference is required' using errcode = '22023';
  end if;

  if p_user_id is null
    or p_subscription_patch is null
    or jsonb_typeof(p_subscription_patch) <> 'object'
    or p_subscription_patch->>'plan' is null
    or p_subscription_patch->>'plan' not in ('free', 'budget', 'sme')
    or p_subscription_patch->>'status' is null
    or p_subscription_patch->>'status' not in ('active', 'trial', 'expired', 'grace_period', 'pending_payment')
    or p_subscription_patch->>'updated_at' is null
    or p_subscription_patch->>'billing_cycle' is null
    or p_subscription_patch->>'billing_cycle' not in ('monthly', 'quarterly')
    or (
      p_subscription_patch->>'pending_billing_cycle' is not null
      and p_subscription_patch->>'pending_billing_cycle' not in ('monthly', 'quarterly')
    )
  then
    raise exception 'invalid Paystack subscription patch' using errcode = '22023';
  end if;

  if p_expected_snapshot is not null and jsonb_typeof(p_expected_snapshot) <> 'object' then
    raise exception 'invalid expected subscription snapshot' using errcode = '22023';
  end if;

  -- Different references for one user serialize here. Duplicates remain idempotent.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if exists (
    select 1 from public.paystack_applied_charges c where c.reference = p_reference
  ) then
    return 'duplicate';
  end if;

  -- A stale event is retried before it claims its reference.
  select s.* into current_subscription
  from public.subscriptions s
  where s.user_id = p_user_id
  for update;
  subscription_exists := found;

  if p_expected_snapshot is null then
    if subscription_exists then
      return 'stale';
    end if;
  elsif not subscription_exists
    or (p_expected_snapshot->>'updated_at')::timestamptz is distinct from current_subscription.updated_at
    or p_expected_snapshot->>'plan' is distinct from current_subscription.plan
    or p_expected_snapshot->>'status' is distinct from current_subscription.status
    or (p_expected_snapshot->>'current_period_start')::timestamptz is distinct from current_subscription.current_period_start
    or (p_expected_snapshot->>'current_period_end')::timestamptz is distinct from current_subscription.current_period_end
    or p_expected_snapshot->>'billing_cycle' is distinct from current_subscription.billing_cycle
    or p_expected_snapshot->>'pending_billing_cycle' is distinct from current_subscription.pending_billing_cycle
    or (p_expected_snapshot->>'trial_ends_at')::timestamptz is distinct from current_subscription.trial_ends_at
    or (p_expected_snapshot->>'grace_period_end')::timestamptz is distinct from current_subscription.grace_period_end
    or (p_expected_snapshot->>'cancel_at_period_end')::boolean is distinct from current_subscription.cancel_at_period_end
  then
    return 'stale';
  end if;

  insert into public.paystack_applied_charges (reference, user_id)
  values (p_reference, p_user_id)
  on conflict (reference) do nothing
  returning reference into claimed_reference;

  if claimed_reference is null then
    return 'duplicate';
  end if;

  -- Payment proof and the first recurring-code binding commit with the charge.
  paid_period := p_subscription_patch->'paid_period_evidence';
  if paid_period is not null and paid_period <> 'null'::jsonb then
    if jsonb_typeof(paid_period) <> 'object'
      or paid_period->>'plan_key' not in ('budget_monthly', 'budget_quarterly', 'sme_monthly', 'sme_quarterly')
      or paid_period->>'billing_cycle' not in ('monthly', 'quarterly')
      or paid_period->>'source' not in ('checkout_intent', 'momo_attempt', 'recurring_charge', 'momo_status')
      or paid_period->>'plan_key' <> (
        coalesce(p_subscription_patch->>'pending_tier', p_subscription_patch->>'plan') || '_' ||
        (paid_period->>'billing_cycle')
      )
      or (paid_period->>'period_start')::timestamptz is distinct from (p_subscription_patch->>'current_period_start')::timestamptz
      or (paid_period->>'period_end')::timestamptz is distinct from (p_subscription_patch->>'current_period_end')::timestamptz
      or (paid_period->>'period_end')::timestamptz <= (paid_period->>'period_start')::timestamptz
    then
      raise exception 'invalid paid-period evidence' using errcode = '22023';
    end if;
    insert into public.subscription_paid_periods (
      reference, user_id, plan_key, billing_cycle, period_start, period_end, source
    ) values (
      p_reference, p_user_id, paid_period->>'plan_key', paid_period->>'billing_cycle',
      (paid_period->>'period_start')::timestamptz, (paid_period->>'period_end')::timestamptz,
      paid_period->>'source'
    );
    update public.subscription_trial_payment_reviews
    set status = 'resolved', resolved_at = now(), updated_at = now()
    where user_id = p_user_id and status = 'open';
  end if;

  recurring_binding := p_subscription_patch->'recurring_binding';
  if recurring_binding is not null and recurring_binding <> 'null'::jsonb then
    if jsonb_typeof(recurring_binding) <> 'object'
      or coalesce(recurring_binding->>'subscription_code', '') !~ '^SUB_[A-Za-z0-9]+$'
      or p_subscription_patch->>'payment_preference' is distinct from 'card'
    then
      raise exception 'invalid recurring subscription binding' using errcode = '22023';
    end if;
    insert into public.paystack_recurring_bindings (subscription_code, user_id, initial_reference)
    values (recurring_binding->>'subscription_code', p_user_id, p_reference)
    on conflict do nothing;
    select * into verified_binding from public.paystack_recurring_bindings
      where subscription_code = recurring_binding->>'subscription_code';
    if verified_binding.user_id is distinct from p_user_id
      or verified_binding.initial_reference is distinct from p_reference
    then
      raise exception 'recurring subscription code is already bound' using errcode = '23505';
    end if;
  end if;

  update public.paystack_checkout_intents
  set consumed_at = now()
  where reference = p_reference
    and user_id = p_user_id
    and consumed_at is null;

  update public.paystack_charge_reconciliation
  set status = 'resolved', resolved_at = now(), last_seen_at = now()
  where reference = p_reference and user_id = p_user_id and status = 'open';

  insert into public.subscriptions (
    user_id,
    plan,
    status,
    paystack_customer_id,
    paystack_subscription_code,
    paystack_plan_code,
    trial_ends_at,
    current_period_start,
    current_period_end,
    cancelled_at,
    updated_at,
    cancel_at_period_end,
    pending_tier,
    pending_tier_start_date,
    payment_preference,
    momo_phone,
    momo_provider,
    next_billing_date,
    last_payment_failed_at,
    grace_period_end,
    billing_cycle,
    pending_billing_cycle
  ) values (
    p_user_id,
    p_subscription_patch->>'plan',
    p_subscription_patch->>'status',
    p_subscription_patch->>'paystack_customer_id',
    p_subscription_patch->>'paystack_subscription_code',
    p_subscription_patch->>'paystack_plan_code',
    (p_subscription_patch->>'trial_ends_at')::timestamptz,
    (p_subscription_patch->>'current_period_start')::timestamptz,
    (p_subscription_patch->>'current_period_end')::timestamptz,
    (p_subscription_patch->>'cancelled_at')::timestamptz,
    (p_subscription_patch->>'updated_at')::timestamptz,
    coalesce((p_subscription_patch->>'cancel_at_period_end')::boolean, false),
    p_subscription_patch->>'pending_tier',
    (p_subscription_patch->>'pending_tier_start_date')::timestamptz,
    p_subscription_patch->>'payment_preference',
    p_subscription_patch->>'momo_phone',
    p_subscription_patch->>'momo_provider',
    (p_subscription_patch->>'next_billing_date')::timestamptz,
    (p_subscription_patch->>'last_payment_failed_at')::timestamptz,
    (p_subscription_patch->>'grace_period_end')::timestamptz,
    coalesce(p_subscription_patch->>'billing_cycle', 'monthly'),
    p_subscription_patch->>'pending_billing_cycle'
  )
  on conflict (user_id) do update set
    plan = excluded.plan,
    status = excluded.status,
    paystack_customer_id = excluded.paystack_customer_id,
    paystack_subscription_code = excluded.paystack_subscription_code,
    paystack_plan_code = excluded.paystack_plan_code,
    trial_ends_at = excluded.trial_ends_at,
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    cancelled_at = excluded.cancelled_at,
    updated_at = excluded.updated_at,
    cancel_at_period_end = excluded.cancel_at_period_end,
    pending_tier = excluded.pending_tier,
    pending_tier_start_date = excluded.pending_tier_start_date,
    payment_preference = excluded.payment_preference,
    momo_phone = excluded.momo_phone,
    momo_provider = excluded.momo_provider,
    next_billing_date = excluded.next_billing_date,
    last_payment_failed_at = excluded.last_payment_failed_at,
    grace_period_end = excluded.grace_period_end,
    billing_cycle = excluded.billing_cycle,
    pending_billing_cycle = excluded.pending_billing_cycle;

  update public.subscription_checkout_reservations
  set status = 'applied', updated_at = now()
  where user_id = p_user_id
    and reference = coalesce(p_subscription_patch->>'checkout_reservation_reference', p_reference)
    and status = 'reserved';

  return 'applied';
end;
$$;
