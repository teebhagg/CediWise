-- Preserve repayment history and atomically write each repayment with its
-- linked budget transaction. Existing linked transactions are retained as
-- legacy history; their historical balance checkpoints are unknown.
create table if not exists public.debt_payments (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  debt_id uuid not null references public.debts(id) on delete restrict,
  amount numeric not null check (amount > 0),
  remaining_before numeric check (remaining_before is null or remaining_before >= 0),
  remaining_after numeric check (remaining_after is null or remaining_after >= 0),
  interest_rate_at_payment numeric check (
    interest_rate_at_payment is null or interest_rate_at_payment between 0 and 100
  ),
  budget_transaction_id uuid not null unique references public.budget_transactions(id) on delete restrict,
  cycle_id uuid not null references public.budget_cycles(id) on delete restrict,
  category_id uuid references public.budget_categories(id) on delete set null,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  source text not null default 'app' check (source in ('app', 'legacy')),
  voided_at timestamptz,
  void_client_id uuid
);

alter table public.debt_payments
  add column if not exists interest_rate_at_payment numeric;
alter table public.debt_payments
  add column if not exists voided_at timestamptz;
alter table public.debt_payments
  add column if not exists void_client_id uuid;
create unique index if not exists debt_payments_void_client_id_idx
  on public.debt_payments (void_client_id) where void_client_id is not null;

create index if not exists debt_payments_user_debt_occurred_idx
  on public.debt_payments (user_id, debt_id, occurred_at desc, id desc);

alter table public.debt_payments enable row level security;

drop policy if exists debt_payments_select_own on public.debt_payments;
create policy debt_payments_select_own
  on public.debt_payments for select
  using (auth.uid() = user_id);

revoke all on public.debt_payments from anon, authenticated;
grant select on public.debt_payments to authenticated;

-- Backfill the history available from the old budget link. Balance snapshots
-- cannot be reconstructed reliably because older debt edits were not ledgered.
insert into public.debt_payments (
  id,
  user_id,
  debt_id,
  amount,
  budget_transaction_id,
  cycle_id,
  category_id,
  occurred_at,
  created_at,
  source
)
select
  bt.id,
  bt.user_id,
  bt.debt_id,
  bt.amount,
  bt.id,
  bt.cycle_id,
  bt.category_id,
  bt.occurred_at,
  bt.created_at,
  'legacy'
from public.budget_transactions as bt
where bt.debt_id is not null
on conflict (id) do nothing;

drop function if exists public.record_debt_payment(uuid, uuid, numeric, uuid, uuid, uuid, timestamptz);
create or replace function public.record_debt_payment(
  p_client_id uuid,
  p_debt_id uuid,
  p_amount numeric,
  p_budget_transaction_id uuid,
  p_cycle_id uuid,
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_interest_rate_at_payment numeric
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_debt public.debts%rowtype;
  v_existing public.debt_payments%rowtype;
  v_remaining_after numeric;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_client_id is null or p_debt_id is null or p_budget_transaction_id is null
     or p_cycle_id is null or p_amount is null or p_amount <= 0
     or p_occurred_at is null then
    raise exception 'Invalid debt payment details' using errcode = '22023';
  end if;
  if p_interest_rate_at_payment is not null
     and p_interest_rate_at_payment not between 0 and 100 then
    raise exception 'Entered interest rate must be between zero and one hundred'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':' || p_client_id::text, 0)
  );

  select * into v_existing
  from public.debt_payments
  where id = p_client_id and user_id = v_user_id;
  if found then
    if v_existing.debt_id is distinct from p_debt_id
       or v_existing.amount is distinct from p_amount
       or v_existing.budget_transaction_id is distinct from p_budget_transaction_id
       or v_existing.cycle_id is distinct from p_cycle_id
       or v_existing.category_id is distinct from p_category_id
       or v_existing.occurred_at is distinct from p_occurred_at
       or v_existing.interest_rate_at_payment is distinct from p_interest_rate_at_payment then
      raise exception 'Payment client id was already used for different details'
        using errcode = '22023';
    end if;
    return;
  end if;

  select * into v_debt
  from public.debts
  where id = p_debt_id and user_id = v_user_id
  for update;
  if not found then
    raise exception 'Debt not found' using errcode = 'P0002';
  end if;
  if not v_debt.is_active then
    raise exception 'Debt is already paid' using errcode = '22023';
  end if;
  if p_amount > v_debt.remaining_amount then
    raise exception 'Payment exceeds remaining debt balance' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.budget_cycles
    where id = p_cycle_id and user_id = v_user_id
  ) then
    raise exception 'Budget cycle not found' using errcode = '23503';
  end if;
  if p_category_id is not null and not exists (
    select 1 from public.budget_categories
    where id = p_category_id and user_id = v_user_id and cycle_id = p_cycle_id
  ) then
    raise exception 'Debt payment category does not belong to the budget cycle'
      using errcode = '23503';
  end if;

  v_remaining_after := v_debt.remaining_amount - p_amount;

  insert into public.budget_transactions (
    id, user_id, cycle_id, bucket, category_id, amount, note,
    occurred_at, source, debt_id
  ) values (
    p_budget_transaction_id, v_user_id, p_cycle_id, 'needs', p_category_id,
    p_amount, 'Debt Payment', p_occurred_at, 'manual', p_debt_id
  );

  update public.debts
  set remaining_amount = v_remaining_after,
      is_active = v_remaining_after > 0,
      updated_at = now()
  where id = p_debt_id and user_id = v_user_id;

  insert into public.debt_payments (
    id, user_id, debt_id, amount, remaining_before, remaining_after,
    interest_rate_at_payment, budget_transaction_id, cycle_id, category_id,
    occurred_at, source
  ) values (
    p_client_id, v_user_id, p_debt_id, p_amount, v_debt.remaining_amount,
    v_remaining_after, p_interest_rate_at_payment, p_budget_transaction_id,
    p_cycle_id, p_category_id, p_occurred_at, 'app'
  );
end;
$$;

revoke all on function public.record_debt_payment(uuid, uuid, numeric, uuid, uuid, uuid, timestamptz, numeric)
  from public, anon;
grant execute on function public.record_debt_payment(uuid, uuid, numeric, uuid, uuid, uuid, timestamptz, numeric)
  to authenticated;

-- Older app versions queued the debt update and budget transaction as two
-- mutations. Preserve those queued transactions in history after they sync.
create or replace function public.record_legacy_debt_payment(
  p_budget_transaction_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_transaction public.budget_transactions%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_transaction
  from public.budget_transactions
  where id = p_budget_transaction_id and user_id = v_user_id;
  if not found then
    raise exception 'Budget transaction not found' using errcode = 'P0002';
  end if;
  if v_transaction.debt_id is null or v_transaction.note is distinct from 'Debt Payment' then
    return;
  end if;

  insert into public.debt_payments (
    id, user_id, debt_id, amount, budget_transaction_id, cycle_id,
    category_id, occurred_at, created_at, source
  ) values (
    v_transaction.id, v_user_id, v_transaction.debt_id, v_transaction.amount,
    v_transaction.id, v_transaction.cycle_id, v_transaction.category_id,
    v_transaction.occurred_at, v_transaction.created_at, 'legacy'
  ) on conflict (id) do nothing;
end;
$$;

revoke all on function public.record_legacy_debt_payment(uuid) from public, anon;
grant execute on function public.record_legacy_debt_payment(uuid) to authenticated;

create or replace function public.void_debt_payment(
  p_client_id uuid,
  p_payment_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_payment public.debt_payments%rowtype;
  v_prior public.debt_payments%rowtype;
  v_debt public.debts%rowtype;
  v_restored_balance numeric;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_client_id is null or p_payment_id is null then
    raise exception 'Invalid void request' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':void:' || p_client_id::text, 0)
  );
  select * into v_prior
  from public.debt_payments
  where user_id = v_user_id and void_client_id = p_client_id;
  if found then
    if v_prior.id = p_payment_id then return; end if;
    raise exception 'Void client id was already used for another payment'
      using errcode = '22023';
  end if;

  select * into v_payment
  from public.debt_payments
  where id = p_payment_id and user_id = v_user_id
  for update;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if v_payment.source <> 'app' then
    raise exception 'Previous payments cannot be voided because their balance details are unknown'
      using errcode = '22023';
  end if;
  if v_payment.voided_at is not null then
    raise exception 'Payment has already been voided' using errcode = '22023';
  end if;

  select * into v_debt
  from public.debts
  where id = v_payment.debt_id and user_id = v_user_id
  for update;
  if not found then
    raise exception 'Debt not found' using errcode = 'P0002';
  end if;
  v_restored_balance := v_debt.remaining_amount + v_payment.amount;
  if v_restored_balance > v_debt.total_amount then
    raise exception 'Voiding this payment would exceed the recorded original balance'
      using errcode = '22023';
  end if;

  update public.budget_transactions
  set amount = 0, note = 'Voided Debt Payment'
  where id = v_payment.budget_transaction_id and user_id = v_user_id;
  if not found then
    raise exception 'Linked budget transaction not found' using errcode = 'P0002';
  end if;

  update public.debts
  set remaining_amount = v_restored_balance,
      is_active = v_restored_balance > 0,
      updated_at = now()
  where id = v_payment.debt_id and user_id = v_user_id;

  update public.debt_payments
  set voided_at = now(), void_client_id = p_client_id
  where id = p_payment_id and user_id = v_user_id;
end;
$$;

revoke all on function public.void_debt_payment(uuid, uuid) from public, anon;
grant execute on function public.void_debt_payment(uuid, uuid) to authenticated;
