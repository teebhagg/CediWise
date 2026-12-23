-- Add annual cadence and immutable amounts for new MoMo attempts.
-- Existing pending attempts deliberately remain NULL and require reconciliation.
alter table public.momo_charge_attempts
  add column if not exists amount_pesewas integer
    check (amount_pesewas is null or amount_pesewas > 0);

alter table public.subscription_paid_periods
  add column if not exists amount_pesewas integer check (amount_pesewas is null or amount_pesewas > 0),
  add column if not exists currency text not null default 'GHS' check (currency = 'GHS');

create table if not exists public.subscription_contract_prices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_key text not null check (plan_key in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly')),
  amount_pesewas integer not null check (amount_pesewas > 0),
  last_reference text not null,
  last_reference_amount_pesewas integer not null check (last_reference_amount_pesewas > 0),
  pending_plan_key text check (pending_plan_key is null or pending_plan_key in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly')),
  pending_amount_pesewas integer check (pending_amount_pesewas is null or pending_amount_pesewas > 0),
  pending_reference text,
  pending_reference_amount_pesewas integer check (pending_reference_amount_pesewas is null or pending_reference_amount_pesewas > 0),
  pending_effective_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint subscription_contract_pending_fields_complete check (
    (pending_plan_key is null and pending_amount_pesewas is null and pending_reference is null and pending_reference_amount_pesewas is null and pending_effective_at is null)
    or (pending_plan_key is not null and pending_amount_pesewas is not null and pending_reference is not null and pending_reference_amount_pesewas is not null and pending_effective_at is not null)
  )
);
alter table public.subscription_contract_prices enable row level security;
revoke all on public.subscription_contract_prices from public, anon, authenticated;
grant all on public.subscription_contract_prices to service_role;
drop policy if exists subscription_contract_prices_service_role on public.subscription_contract_prices;
create policy subscription_contract_prices_service_role on public.subscription_contract_prices
  for all to service_role using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

create table if not exists public.subscription_credit_upgrade_intents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  from_plan_key text not null check (from_plan_key in ('budget_monthly','budget_quarterly','budget_yearly')),
  target_plan_key text not null check (target_plan_key in ('sme_monthly','sme_quarterly','sme_yearly')),
  current_billing_cycle text not null check (current_billing_cycle in ('monthly','quarterly','yearly')),
  target_billing_cycle text not null check (target_billing_cycle in ('monthly','quarterly','yearly')),
  original_paid_reference text not null references public.paystack_applied_charges(reference),
  verified_paid_amount_pesewas integer not null check (verified_paid_amount_pesewas > 0),
  target_current_amount_pesewas integer not null check (target_current_amount_pesewas > 0),
  target_next_amount_pesewas integer not null check (target_next_amount_pesewas > 0),
  currency text not null default 'GHS' check (currency = 'GHS'),
  subscription_snapshot jsonb not null,
  period_start timestamptz not null,
  period_end timestamptz not null check (period_end > period_start),
  expires_at timestamptz not null,
  applied_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.subscription_credit_upgrade_intents enable row level security;
revoke all on public.subscription_credit_upgrade_intents from public, anon, authenticated;
grant all on public.subscription_credit_upgrade_intents to service_role;
drop policy if exists subscription_credit_upgrade_intents_service_role on public.subscription_credit_upgrade_intents;
create policy subscription_credit_upgrade_intents_service_role on public.subscription_credit_upgrade_intents
  for all to service_role using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create unique index if not exists subscription_credit_upgrade_one_open_per_user_idx
  on public.subscription_credit_upgrade_intents(user_id)
  where applied_at is null and released_at is null;

alter table public.subscriptions
  drop constraint if exists subscriptions_billing_cycle_check,
  add constraint subscriptions_billing_cycle_check
    check (billing_cycle in ('monthly', 'quarterly', 'yearly')),
  drop constraint if exists subscriptions_pending_billing_cycle_check,
  add constraint subscriptions_pending_billing_cycle_check
    check (pending_billing_cycle is null or pending_billing_cycle in ('monthly', 'quarterly', 'yearly'));

alter table public.subscription_paid_periods
  drop constraint if exists subscription_paid_periods_plan_key_check,
  add constraint subscription_paid_periods_plan_key_check
    check (plan_key in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly')),
  drop constraint if exists subscription_paid_periods_billing_cycle_check,
  add constraint subscription_paid_periods_billing_cycle_check
    check (billing_cycle in ('monthly','quarterly','yearly'));

alter table public.subscription_trial_payment_reviews
  drop constraint if exists subscription_trial_payment_reviews_billing_cycle_check,
  add constraint subscription_trial_payment_reviews_billing_cycle_check
    check (billing_cycle is null or billing_cycle in ('monthly','quarterly','yearly'));

alter table public.subscription_checkout_reservations
  drop constraint if exists subscription_checkout_reservations_plan_key_check,
  add constraint subscription_checkout_reservations_plan_key_check
    check (plan_key in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly'));

alter table public.paystack_checkout_intents
  add column if not exists contract_price_pesewas integer check (contract_price_pesewas is null or contract_price_pesewas > 0),
  add column if not exists pending_contract_plan_key text check (pending_contract_plan_key is null or pending_contract_plan_key in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly')),
  add column if not exists pending_contract_price_pesewas integer check (pending_contract_price_pesewas is null or pending_contract_price_pesewas > 0),
  drop constraint if exists paystack_checkout_intents_plan_key_check,
  add constraint paystack_checkout_intents_plan_key_check
    check (plan_key in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly')),
  drop constraint if exists paystack_checkout_intents_billing_cycle_check,
  add constraint paystack_checkout_intents_billing_cycle_check
    check (billing_cycle is null or billing_cycle in ('monthly','quarterly','yearly')),
  drop constraint if exists paystack_checkout_intents_pending_billing_cycle_after_check,
  add constraint paystack_checkout_intents_pending_billing_cycle_after_check
    check (pending_billing_cycle_after is null or pending_billing_cycle_after in ('monthly','quarterly','yearly'));

alter table public.paystack_charge_reconciliation
  drop constraint if exists paystack_charge_reconciliation_plan_key_check,
  add constraint paystack_charge_reconciliation_plan_key_check
    check (plan_key is null or plan_key in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly'));

comment on column public.momo_charge_attempts.amount_pesewas is
  'Server-selected amount for new attempts. Historical null rows may be bound only to the exact successful Paystack verification/webhook amount for the same user and reference; never infer from the catalog.';

create or replace function public.payment_reference_events_agree(p_user_id uuid, p_reference text, p_expected_amount_pesewas integer)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select p_user_id is not null and p_reference is not null and p_expected_amount_pesewas > 0
    and not exists (
      select 1 from public.subscription_payment_events e
      where e.user_id = p_user_id and e.reference = p_reference and e.event_type = 'charge.success'
        and (e.provider_status is distinct from 'success' or e.currency is distinct from 'GHS'
          or e.amount_pesewas is distinct from p_expected_amount_pesewas)
    )
    and not exists (
      select 1 from public.subscription_payment_events e
      where e.user_id = p_user_id and e.reference = p_reference
        and e.event_type in ('refund.pending','refund.processing','refund.processed','charge.dispute.create','charge.dispute.remind','charge.dispute.resolve')
    );
$$;
revoke all on function public.payment_reference_events_agree(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.payment_reference_events_agree(uuid,text,integer) to service_role;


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
    or p_plan_key not in ('budget_monthly', 'budget_quarterly', 'budget_yearly', 'sme_monthly', 'sme_quarterly', 'sme_yearly')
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

create or replace function public.schedule_subscription_cadence(
  p_user_id uuid,
  p_expected_updated_at timestamptz,
  p_current_plan_key text,
  p_current_amount_pesewas integer,
  p_current_reference text,
  p_target_plan_key text,
  p_target_amount_pesewas integer
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  current_subscription public.subscriptions%rowtype;
  current_contract public.subscription_contract_prices%rowtype;
  current_plan_key text;
  target_cycle text;
  backing_amount integer;
  contract_is_trusted boolean := false;
begin
  if p_user_id is null or p_expected_updated_at is null or p_current_reference is null
    or p_current_amount_pesewas is null or p_target_amount_pesewas is null
    or p_current_amount_pesewas <= 0 or p_target_amount_pesewas <= 0
    or p_current_plan_key not in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly')
    or p_target_plan_key not in ('budget_monthly','budget_quarterly','budget_yearly','sme_monthly','sme_quarterly','sme_yearly')
  then raise exception 'invalid cadence schedule' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select * into current_subscription from public.subscriptions where user_id = p_user_id for update;
  if not found or current_subscription.status <> 'active' or current_subscription.payment_preference <> 'momo'
    or current_subscription.paystack_subscription_code is not null or current_subscription.updated_at <> p_expected_updated_at
    or current_subscription.current_period_end is null or current_subscription.current_period_end <= now()
  then return 'stale'; end if;
  current_plan_key := current_subscription.plan || '_' || current_subscription.billing_cycle;
  target_cycle := split_part(p_target_plan_key, '_', 2);
  if current_plan_key <> p_current_plan_key or split_part(p_target_plan_key, '_', 1) <> current_subscription.plan
    or target_cycle = current_subscription.billing_cycle
  then return 'invalid_plan'; end if;
  if exists (select 1 from public.paystack_checkout_intents i where i.user_id = p_user_id
      and i.consumed_at is null and i.released_at is null and i.expires_at > now())
    or exists (select 1 from public.momo_charge_attempts m where m.user_id = p_user_id and m.status = 'pending')
    or exists (select 1 from public.subscription_checkout_reservations r where r.user_id = p_user_id
      and r.status = 'reserved' and r.expires_at > now())
  then return 'checkout_pending'; end if;
  select * into current_contract from public.subscription_contract_prices
    where user_id = p_user_id for update;
  if found and current_contract.plan_key = p_current_plan_key
    and current_contract.amount_pesewas = p_current_amount_pesewas
    and current_contract.last_reference = p_current_reference
    and exists (select 1 from public.paystack_applied_charges a
      where a.reference = current_contract.last_reference and a.user_id = p_user_id)
    and public.payment_reference_events_agree(p_user_id, current_contract.last_reference, current_contract.last_reference_amount_pesewas)
  then
    contract_is_trusted := true;
    backing_amount := current_contract.last_reference_amount_pesewas;
  end if;
  if not exists (
    select 1 from public.subscription_paid_periods p
    join public.paystack_applied_charges a on a.reference = p.reference and a.user_id = p.user_id
    where p.reference = p_current_reference and p.user_id = p_user_id and p.plan_key = p_current_plan_key
      and p.period_start = current_subscription.current_period_start and p.period_end = current_subscription.current_period_end
      and p.currency = 'GHS' and (p.amount_pesewas = p_current_amount_pesewas or (
        p.amount_pesewas is null and (
          exists (select 1 from public.paystack_checkout_intents i where i.reference = p_current_reference
            and i.user_id = p_user_id and i.plan_key = p_current_plan_key and i.intent_kind = 'immediate_full'
            and i.amount_pesewas = p_current_amount_pesewas and i.currency = 'GHS' and i.consumed_at is not null)
          or exists (select 1 from public.momo_charge_attempts m where m.paystack_reference = p_current_reference
            and m.user_id = p_user_id and m.plan_key = p_current_plan_key and m.status = 'success'
            and m.amount_pesewas = p_current_amount_pesewas)
          or exists (select 1 from public.subscription_payment_events e where e.reference = p_current_reference
            and e.user_id = p_user_id and e.event_type = 'charge.success' and e.provider_status = 'success'
            and e.currency = 'GHS' and e.amount_pesewas = p_current_amount_pesewas
            and (select count(distinct x.amount_pesewas) from public.subscription_payment_events x
              where x.reference = p_current_reference and x.user_id = p_user_id and x.event_type = 'charge.success'
                and x.provider_status = 'success' and x.currency = 'GHS') = 1)
        )
      )) and public.payment_reference_events_agree(p_user_id, p_current_reference,
        coalesce(p.amount_pesewas, p_current_amount_pesewas))
      and not exists (select 1 from public.subscription_payment_events e
        where e.reference = p_current_reference and e.user_id = p_user_id
          and e.event_type in ('refund.pending','refund.processing','refund.processed','charge.dispute.create','charge.dispute.remind','charge.dispute.resolve'))
  ) and not contract_is_trusted then return 'payment_requires_reconciliation'; end if;
  if not contract_is_trusted then backing_amount := p_current_amount_pesewas; end if;
  update public.subscriptions set pending_billing_cycle = target_cycle, updated_at = now() where user_id = p_user_id;
  insert into public.subscription_contract_prices (
    user_id, plan_key, amount_pesewas, last_reference, last_reference_amount_pesewas,
    pending_plan_key, pending_amount_pesewas, pending_reference, pending_reference_amount_pesewas,
    pending_effective_at, updated_at
  ) values (
    p_user_id, p_current_plan_key, p_current_amount_pesewas, p_current_reference, backing_amount,
    p_target_plan_key, p_target_amount_pesewas, p_current_reference, backing_amount,
    current_subscription.current_period_end, now()
  ) on conflict (user_id) do update set
    amount_pesewas = excluded.amount_pesewas,
    plan_key = excluded.plan_key, last_reference = excluded.last_reference,
    last_reference_amount_pesewas = excluded.last_reference_amount_pesewas,
    pending_plan_key = excluded.pending_plan_key, pending_amount_pesewas = excluded.pending_amount_pesewas,
    pending_reference = excluded.pending_reference, pending_reference_amount_pesewas = excluded.pending_reference_amount_pesewas,
    pending_effective_at = excluded.pending_effective_at,
    updated_at = excluded.updated_at;
  return 'scheduled';
end;
$$;
revoke all on function public.schedule_subscription_cadence(uuid,timestamptz,text,integer,text,text,integer) from public, anon, authenticated;
grant execute on function public.schedule_subscription_cadence(uuid,timestamptz,text,integer,text,text,integer) to service_role;

create or replace function public.apply_subscription_credit_upgrade(p_user_id uuid, p_intent_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  intent public.subscription_credit_upgrade_intents%rowtype;
  current_subscription public.subscriptions%rowtype;
  has_paid_proof boolean;
begin
  if p_user_id is null or p_intent_id is null then
    raise exception 'user and confirmation reference are required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select * into intent from public.subscription_credit_upgrade_intents
    where id = p_intent_id and user_id = p_user_id for update;
  if not found then return 'not_found'; end if;
  if intent.applied_at is not null then return 'duplicate'; end if;
  if intent.released_at is not null or intent.expires_at <= now() or intent.period_end <= now() then return 'stale'; end if;
  if intent.verified_paid_amount_pesewas < intent.target_current_amount_pesewas then return 'invalid_credit'; end if;

  select * into current_subscription from public.subscriptions where user_id = p_user_id for update;
  if not found or current_subscription.plan <> 'budget' or current_subscription.status <> 'active'
    or current_subscription.payment_preference = 'card'
    or current_subscription.paystack_subscription_code is not null
    or current_subscription.billing_cycle <> intent.current_billing_cycle
    or current_subscription.current_period_start is distinct from intent.period_start
    or current_subscription.current_period_end is distinct from intent.period_end
    or current_subscription.updated_at is distinct from (intent.subscription_snapshot->>'updated_at')::timestamptz
    or current_subscription.plan is distinct from intent.subscription_snapshot->>'plan'
    or current_subscription.status is distinct from intent.subscription_snapshot->>'status'
    or current_subscription.pending_billing_cycle is distinct from intent.subscription_snapshot->>'pending_billing_cycle'
    or current_subscription.cancel_at_period_end is distinct from coalesce((intent.subscription_snapshot->>'cancel_at_period_end')::boolean, false)
  then return 'stale'; end if;

  select exists (
    select 1 from public.subscription_paid_periods p
    where p.reference = intent.original_paid_reference and p.user_id = p_user_id
      and p.plan_key = intent.from_plan_key and p.period_start = intent.period_start and p.period_end = intent.period_end
      and p.currency = 'GHS'
      and (p.amount_pesewas = intent.verified_paid_amount_pesewas or (
        p.amount_pesewas is null and (
          exists (select 1 from public.paystack_checkout_intents i
            where i.reference = intent.original_paid_reference and i.user_id = p_user_id
              and i.plan_key = intent.from_plan_key and i.intent_kind = 'immediate_full'
              and i.currency = 'GHS' and i.amount_pesewas = intent.verified_paid_amount_pesewas and i.consumed_at is not null)
          or exists (select 1 from public.momo_charge_attempts m
            where m.paystack_reference = intent.original_paid_reference and m.user_id = p_user_id
              and m.plan_key = intent.from_plan_key and m.status = 'success'
              and m.amount_pesewas = intent.verified_paid_amount_pesewas)
          or exists (select 1 from public.subscription_payment_events e
            where e.user_id = p_user_id and e.reference = intent.original_paid_reference
              and e.event_type = 'charge.success' and e.provider_status = 'success'
              and e.currency = 'GHS' and e.amount_pesewas = intent.verified_paid_amount_pesewas
              and (select count(distinct x.amount_pesewas) from public.subscription_payment_events x
                where x.user_id = p_user_id and x.reference = intent.original_paid_reference
                  and x.event_type = 'charge.success' and x.provider_status = 'success'
                  and x.currency = 'GHS') = 1)
        )
      ))
  ) and exists (
    select 1 from public.paystack_applied_charges a
    where a.reference = intent.original_paid_reference and a.user_id = p_user_id
  ) and public.payment_reference_events_agree(
    p_user_id, intent.original_paid_reference, intent.verified_paid_amount_pesewas
  ) and not exists (
    select 1 from public.subscription_payment_events e
    where e.user_id = p_user_id and e.reference = intent.original_paid_reference
      and e.event_type in ('refund.pending','refund.processing','refund.processed','charge.dispute.create','charge.dispute.remind','charge.dispute.resolve')
  ) and not exists (
    select 1 from public.subscription_payment_events e
    where e.user_id = p_user_id and e.reference = intent.original_paid_reference and e.event_type = 'charge.success'
      and (e.provider_status is distinct from 'success' or e.currency is distinct from 'GHS' or e.amount_pesewas is distinct from intent.verified_paid_amount_pesewas)
  ) into has_paid_proof;
  if not has_paid_proof then return 'invalid_credit'; end if;

  if exists (select 1 from public.paystack_checkout_intents i where i.user_id = p_user_id
      and i.consumed_at is null and i.released_at is null and i.expires_at > now())
    or exists (select 1 from public.momo_charge_attempts m where m.user_id = p_user_id and m.status = 'pending')
    or exists (select 1 from public.subscription_checkout_reservations r where r.user_id = p_user_id
      and r.status = 'reserved' and r.expires_at > now())
  then return 'checkout_pending'; end if;

  update public.subscriptions set
    plan = 'sme', status = 'active', pending_tier = null, pending_tier_start_date = null,
    pending_billing_cycle = case when intent.target_billing_cycle <> intent.current_billing_cycle
      then intent.target_billing_cycle else current_subscription.pending_billing_cycle end,
    updated_at = now()
  where user_id = p_user_id;
  insert into public.subscription_contract_prices (
    user_id, plan_key, amount_pesewas, last_reference, last_reference_amount_pesewas, pending_plan_key,
    pending_amount_pesewas, pending_reference, pending_reference_amount_pesewas, pending_effective_at, updated_at
  ) values (
    p_user_id, 'sme_' || intent.current_billing_cycle, intent.target_current_amount_pesewas,
    intent.original_paid_reference, intent.verified_paid_amount_pesewas,
    case when intent.target_billing_cycle <> intent.current_billing_cycle then intent.target_plan_key else null end,
    case when intent.target_billing_cycle <> intent.current_billing_cycle then intent.target_next_amount_pesewas else null end,
    case when intent.target_billing_cycle <> intent.current_billing_cycle then intent.original_paid_reference else null end,
    case when intent.target_billing_cycle <> intent.current_billing_cycle then intent.verified_paid_amount_pesewas else null end,
    case when intent.target_billing_cycle <> intent.current_billing_cycle then intent.period_end else null end,
    now()
  )
  on conflict (user_id) do update set
    plan_key = excluded.plan_key, amount_pesewas = excluded.amount_pesewas,
    last_reference = excluded.last_reference, last_reference_amount_pesewas = excluded.last_reference_amount_pesewas,
    pending_plan_key = excluded.pending_plan_key,
    pending_amount_pesewas = excluded.pending_amount_pesewas, pending_reference = excluded.pending_reference,
    pending_reference_amount_pesewas = excluded.pending_reference_amount_pesewas,
    pending_effective_at = excluded.pending_effective_at, updated_at = excluded.updated_at;
  update public.subscription_credit_upgrade_intents set applied_at = now() where id = p_intent_id;
  return 'applied';
end;
$$;
revoke all on function public.apply_subscription_credit_upgrade(uuid, uuid) from public, anon, authenticated;
grant execute on function public.apply_subscription_credit_upgrade(uuid, uuid) to service_role;

create or replace function public.release_subscription_credit_upgrade(p_user_id uuid, p_intent_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  intent public.subscription_credit_upgrade_intents%rowtype;
begin
  if p_user_id is null or p_intent_id is null then
    raise exception 'user and confirmation reference are required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select * into intent from public.subscription_credit_upgrade_intents
    where id = p_intent_id and user_id = p_user_id for update;
  if not found then return 'not_found'; end if;
  if intent.applied_at is not null then return 'already_applied'; end if;
  update public.subscription_credit_upgrade_intents set released_at = coalesce(released_at, now()) where id = p_intent_id;
  return 'released';
end;
$$;
revoke all on function public.release_subscription_credit_upgrade(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_subscription_credit_upgrade(uuid, uuid) to service_role;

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
  contract_price jsonb;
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
    or p_subscription_patch->>'billing_cycle' not in ('monthly', 'quarterly', 'yearly')
    or (
      p_subscription_patch->>'pending_billing_cycle' is not null
      and p_subscription_patch->>'pending_billing_cycle' not in ('monthly', 'quarterly', 'yearly')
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
      or paid_period->>'plan_key' is null
      or paid_period->>'plan_key' not in ('budget_monthly', 'budget_quarterly', 'budget_yearly', 'sme_monthly', 'sme_quarterly', 'sme_yearly')
      or paid_period->>'billing_cycle' is null
      or paid_period->>'billing_cycle' not in ('monthly', 'quarterly', 'yearly')
      or paid_period->>'source' is null
      or paid_period->>'source' not in ('checkout_intent', 'momo_attempt', 'recurring_charge', 'momo_status')
      or (paid_period->>'amount_pesewas' is not null and (paid_period->>'amount_pesewas')::integer <= 0)
      or (paid_period->>'currency' is not null and paid_period->>'currency' is distinct from 'GHS')
      or paid_period->>'period_start' is null
      or paid_period->>'period_end' is null
      or paid_period->>'plan_key' <> (
        (coalesce(p_subscription_patch->>'pending_tier', p_subscription_patch->>'plan')) || '_' ||
        (paid_period->>'billing_cycle')
      )
      or (paid_period->>'period_start')::timestamptz is distinct from (p_subscription_patch->>'current_period_start')::timestamptz
      or (paid_period->>'period_end')::timestamptz is distinct from (p_subscription_patch->>'current_period_end')::timestamptz
      or (paid_period->>'period_end')::timestamptz <= (paid_period->>'period_start')::timestamptz
    then
      raise exception 'invalid paid-period evidence' using errcode = '22023';
    end if;
    insert into public.subscription_paid_periods (
      reference, user_id, plan_key, billing_cycle, period_start, period_end, source, amount_pesewas, currency
    ) values (
      p_reference, p_user_id, paid_period->>'plan_key', paid_period->>'billing_cycle',
      (paid_period->>'period_start')::timestamptz, (paid_period->>'period_end')::timestamptz,
      paid_period->>'source', nullif(paid_period->>'amount_pesewas', '')::integer, coalesce(paid_period->>'currency', 'GHS')
    );
    if paid_period->>'amount_pesewas' is not null then
      insert into public.subscription_contract_prices (user_id, plan_key, amount_pesewas, last_reference, last_reference_amount_pesewas, updated_at)
      values (p_user_id, paid_period->>'plan_key', (paid_period->>'amount_pesewas')::integer, p_reference, (paid_period->>'amount_pesewas')::integer, now())
      on conflict (user_id) do update set
        plan_key = excluded.plan_key,
        amount_pesewas = excluded.amount_pesewas,
        last_reference = excluded.last_reference,
        last_reference_amount_pesewas = excluded.last_reference_amount_pesewas,
        pending_plan_key = case when p_subscription_patch->>'pending_billing_cycle' is not null
          and public.subscription_contract_prices.pending_plan_key = (split_part(paid_period->>'plan_key', '_', 1) || '_' || (p_subscription_patch->>'pending_billing_cycle'))
          then public.subscription_contract_prices.pending_plan_key else null end,
        pending_amount_pesewas = case when p_subscription_patch->>'pending_billing_cycle' is not null
          and public.subscription_contract_prices.pending_plan_key = (split_part(paid_period->>'plan_key', '_', 1) || '_' || (p_subscription_patch->>'pending_billing_cycle'))
          then public.subscription_contract_prices.pending_amount_pesewas else null end,
        pending_reference = case when p_subscription_patch->>'pending_billing_cycle' is not null
          and public.subscription_contract_prices.pending_plan_key = (split_part(paid_period->>'plan_key', '_', 1) || '_' || (p_subscription_patch->>'pending_billing_cycle'))
          then public.subscription_contract_prices.pending_reference else null end,
        pending_reference_amount_pesewas = case when p_subscription_patch->>'pending_billing_cycle' is not null
          and public.subscription_contract_prices.pending_plan_key = (split_part(paid_period->>'plan_key', '_', 1) || '_' || (p_subscription_patch->>'pending_billing_cycle'))
          then public.subscription_contract_prices.pending_reference_amount_pesewas else null end,
        pending_effective_at = case when p_subscription_patch->>'pending_billing_cycle' is not null
          and public.subscription_contract_prices.pending_plan_key = (split_part(paid_period->>'plan_key', '_', 1) || '_' || (p_subscription_patch->>'pending_billing_cycle'))
          then public.subscription_contract_prices.pending_effective_at else null end,
        updated_at = excluded.updated_at;
    end if;
    update public.subscription_trial_payment_reviews
    set status = 'resolved', resolved_at = now(), updated_at = now()
    where user_id = p_user_id and status = 'open';
  end if;

  contract_price := p_subscription_patch->'contract_price_evidence';
  if contract_price is not null and contract_price <> 'null'::jsonb then
    if jsonb_typeof(contract_price) <> 'object'
      or contract_price->>'plan_key' is null
      or contract_price->>'plan_key' <> ((p_subscription_patch->>'plan') || '_' || (p_subscription_patch->>'billing_cycle'))
      or contract_price->>'reference' is null
      or contract_price->>'reference' is distinct from p_reference
      or contract_price->>'amount_pesewas' is null
      or (contract_price->>'amount_pesewas')::integer <= 0
      or contract_price->>'reference_amount_pesewas' is null
      or (contract_price->>'reference_amount_pesewas')::integer <= 0
      or not exists (select 1 from public.paystack_checkout_intents i
        where i.reference = p_reference and i.user_id = p_user_id and i.intent_kind = 'immediate_proration'
          and i.amount_pesewas = (contract_price->>'reference_amount_pesewas')::integer and i.currency = 'GHS')
      or contract_price->>'currency' is null
      or contract_price->>'currency' is distinct from 'GHS'
      or (p_subscription_patch->>'pending_billing_cycle' is null and contract_price->>'pending_plan_key' is not null)
      or (p_subscription_patch->>'pending_billing_cycle' is not null and
        contract_price->>'pending_plan_key' is distinct from ((p_subscription_patch->>'plan') || '_' || (p_subscription_patch->>'pending_billing_cycle')))
      or (contract_price->>'pending_plan_key' is not null and (
        contract_price->>'pending_amount_pesewas' is null
        or (contract_price->>'pending_amount_pesewas')::integer <= 0
        or contract_price->>'pending_reference' is distinct from p_reference
        or (contract_price->>'pending_reference_amount_pesewas')::integer is distinct from (contract_price->>'reference_amount_pesewas')::integer
        or (contract_price->>'pending_effective_at')::timestamptz is distinct from (p_subscription_patch->>'current_period_end')::timestamptz
      ))
    then
      raise exception 'invalid contracted-price evidence' using errcode = '22023';
    end if;
    insert into public.subscription_contract_prices (
      user_id, plan_key, amount_pesewas, last_reference, last_reference_amount_pesewas,
      pending_plan_key, pending_amount_pesewas, pending_reference, pending_reference_amount_pesewas, pending_effective_at, updated_at
    ) values (
      p_user_id, contract_price->>'plan_key', (contract_price->>'amount_pesewas')::integer, p_reference,
      (contract_price->>'reference_amount_pesewas')::integer,
      contract_price->>'pending_plan_key', nullif(contract_price->>'pending_amount_pesewas', '')::integer,
      contract_price->>'pending_reference', nullif(contract_price->>'pending_reference_amount_pesewas', '')::integer,
      nullif(contract_price->>'pending_effective_at', '')::timestamptz, now()
    )
    on conflict (user_id) do update set
      plan_key = excluded.plan_key,
      amount_pesewas = excluded.amount_pesewas,
      last_reference = excluded.last_reference,
      last_reference_amount_pesewas = excluded.last_reference_amount_pesewas,
      pending_plan_key = excluded.pending_plan_key,
      pending_amount_pesewas = excluded.pending_amount_pesewas,
      pending_reference = excluded.pending_reference,
      pending_reference_amount_pesewas = excluded.pending_reference_amount_pesewas,
      pending_effective_at = excluded.pending_effective_at,
      updated_at = excluded.updated_at;
  elsif exists (
    select 1 from public.paystack_checkout_intents i
    where i.reference = p_reference and i.user_id = p_user_id
      and i.intent_kind = 'immediate_proration' and i.currency = 'GHS'
  ) then
    -- A legacy paid proration proves the upgraded tier, but contains no next
    -- renewal price. Remove the old tier's contract so it cannot be reused.
    delete from public.subscription_contract_prices where user_id = p_user_id;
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
