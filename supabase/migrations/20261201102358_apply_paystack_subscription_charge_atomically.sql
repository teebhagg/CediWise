-- Atomically claim a Paystack reference and apply its server-verified subscription patch.
begin;

alter table public.momo_charge_attempts
  add column if not exists request_fingerprint text;
comment on column public.momo_charge_attempts.request_fingerprint is
  'HMAC fingerprint of the plan and MoMo destination used to prevent idempotency-key replay with altered charge details.';

create table if not exists public.paystack_checkout_intents (
  reference text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_key text not null check (plan_key in (
    'budget_monthly', 'budget_quarterly', 'sme_monthly', 'sme_quarterly'
  )),
  intent_kind text not null check (intent_kind in ('immediate_full', 'immediate_proration')),
  amount_pesewas integer not null check (amount_pesewas > 0),
  currency text not null check (currency = 'GHS'),
  quoted_period_start timestamptz,
  quoted_period_end timestamptz,
  billing_cycle text check (billing_cycle is null or billing_cycle in ('monthly', 'quarterly')),
  pending_billing_cycle_after text check (
    pending_billing_cycle_after is null or pending_billing_cycle_after in ('monthly', 'quarterly')
  ),
  subscription_snapshot jsonb,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.paystack_checkout_intents enable row level security;
revoke all on public.paystack_checkout_intents from public, anon, authenticated;
grant select, insert, update on public.paystack_checkout_intents to service_role;
create index if not exists paystack_checkout_intents_user_expires_idx
  on public.paystack_checkout_intents (user_id, expires_at);

comment on table public.paystack_checkout_intents is
  'Server-issued, reference-bound checkout quote and subscription snapshot for one-time card charges.';

create table if not exists public.paystack_charge_reconciliation (
  reference text primary key,
  user_id uuid references auth.users (id) on delete cascade,
  plan_key text check (plan_key is null or plan_key in (
    'budget_monthly', 'budget_quarterly', 'sme_monthly', 'sme_quarterly'
  )),
  intent_kind text check (intent_kind is null or intent_kind in ('immediate_full', 'immediate_proration')),
  amount_pesewas integer check (amount_pesewas is null or amount_pesewas > 0),
  observed_amount_pesewas integer check (observed_amount_pesewas is null or observed_amount_pesewas > 0),
  observed_currency text,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.paystack_charge_reconciliation enable row level security;
revoke all on public.paystack_charge_reconciliation from public, anon, authenticated;
grant select, insert, update on public.paystack_charge_reconciliation to service_role;
create index if not exists paystack_charge_reconciliation_open_idx
  on public.paystack_charge_reconciliation (status, first_seen_at)
  where status = 'open';
comment on table public.paystack_charge_reconciliation is
  'Durable operator-visible record for paid Paystack intents that cannot safely apply automatically.';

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

  return 'applied';
end;
$$;

revoke all on function public.apply_paystack_subscription_charge(text, uuid, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.apply_paystack_subscription_charge(text, uuid, jsonb, jsonb)
  to service_role;

comment on function public.apply_paystack_subscription_charge(text, uuid, jsonb, jsonb) is
  'Serializes per user, rejects stale subscription snapshots, and atomically deduplicates a Paystack reference before applying the server-verified upsert.';

commit;
