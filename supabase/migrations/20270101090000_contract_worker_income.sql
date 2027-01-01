-- Contract workers whose pay varies: pay settings, payments received, and budget
-- months that carry leftover money forward instead of moving it to Savings.
-- Design: docs/superpowers/specs/2027-01-01-contract-worker-income-design.md
begin;

alter table public.profiles
  add column if not exists work_type text not null default 'salaried',
  add column if not exists income_pattern text not null default 'fixed',
  add column if not exists tax_treatment text,
  add column if not exists monthly_budget_target numeric,
  add column if not exists low_month_income numeric,
  add constraint profiles_work_type_check check (work_type in ('salaried', 'contract')),
  add constraint profiles_income_pattern_check check (income_pattern in ('fixed', 'variable')),
  add constraint profiles_tax_treatment_check check (tax_treatment in ('payroll', 'client_withholds', 'none', 'not_sure')),
  add constraint profiles_monthly_budget_target_check check (monthly_budget_target > 0 and monthly_budget_target < 1000000000000),
  add constraint profiles_low_month_income_check check (low_month_income >= 0 and low_month_income < 1000000000000),
  add constraint profiles_variable_income_target_check check (income_pattern = 'fixed' or monthly_budget_target is not null);

-- Saved on each month, so changing how someone is paid never rewrites past months.
alter table public.budget_cycles
  add column if not exists income_mode text not null default 'fixed',
  add column if not exists income_target numeric,
  add column if not exists carried_in_confirmed numeric,
  add constraint budget_cycles_income_mode_check check (income_mode in ('fixed', 'variable')),
  add constraint budget_cycles_income_target_check check (
    (income_mode = 'fixed' and income_target is null and carried_in_confirmed is null)
    or (income_mode = 'variable' and income_target is not null and income_target > 0 and income_target < 1000000000000)),
  add constraint budget_cycles_carried_in_confirmed_check check (
    carried_in_confirmed >= 0 and carried_in_confirmed < 1000000000000);

comment on column public.budget_cycles.carried_in_confirmed is
  'What the person said was left from the month before. Replaces the worked-out amount.';

-- The account decides the pay type of a new month, so an older app cannot get it wrong.
create function budget_history_private.set_cycle_income_mode() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pattern text;
  target numeric;
begin
  select p.income_pattern, p.monthly_budget_target into pattern, target
    from public.profiles p where p.id = new.user_id;
  if pattern = 'variable' then
    new.income_mode := 'variable';
    new.income_target := coalesce(new.income_target, target);
  else
    new.income_mode := 'fixed';
    new.income_target := null;
    new.carried_in_confirmed := null;
  end if;
  return new;
end;
$$;
revoke all on function budget_history_private.set_cycle_income_mode() from public, anon, authenticated, service_role;
create trigger budget_cycle_income_mode before insert on public.budget_cycles
  for each row execute function budget_history_private.set_cycle_income_mode();

create table public.income_payments (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'payment' check (kind in ('payment', 'opening')),
  received_on date not null,
  amount_received numeric not null check (
    amount_received >= 0 and amount_received < 1000000000000 and amount_received = round(amount_received, 2)),
  tax_withheld numeric check (
    tax_withheld >= 0 and tax_withheld < 1000000000000 and tax_withheld = round(tax_withheld, 2)),
  payer text check (char_length(payer) <= 120),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint income_payments_amount_by_kind_check check (kind = 'opening' or amount_received > 0)
);
create index income_payments_user_received_idx on public.income_payments (user_id, received_on);

alter table public.income_payments enable row level security;
create policy income_payments_self on public.income_payments
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.income_payments from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.income_payments to authenticated;
grant select on public.income_payments to service_role;

comment on table public.income_payments is
  'Money received by people whose pay varies. "opening" is the money they had when they started. Rows are private to their owner.';

create function budget_history_private.validate_income_payment_date() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One day of slack for phones east of Ghana. The app itself allows no future dates.
  if new.received_on > pg_catalog.timezone('Africa/Accra', pg_catalog.now())::date + 1 then
    raise exception 'payment date is in the future' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function budget_history_private.validate_income_payment_date() from public, anon, authenticated, service_role;
create trigger income_payment_date before insert or update of received_on on public.income_payments
  for each row execute function budget_history_private.validate_income_payment_date();

-- Payments change budget totals, so saved copies on phones must refresh.
create trigger budget_history_income_payment_revision after insert or update or delete on public.income_payments
  for each row execute function budget_history_private.advance_revision();

-- Must give the same answers as computeVariableMonths in the app's utils/cycleIncome.ts.
-- starts_fresh, carried_in_confirmed and entries let the phone redo the sums offline.
-- STABLE keeps the revision and every sum on one snapshot.
create function budget_history_private.variable_income_state(owner_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  month record;
  carried numeric := 0;
  previous_unlogged boolean := false;
  starts_fresh boolean := true;
  carried_in numeric;
  available numeric;
  this_month numeric;
  left_now numeric;
  months jsonb := '[]'::jsonb;
begin
  for month in
    select c.id, c.start_date, c.end_date, c.income_mode, c.carried_in_confirmed,
      pg_catalog.round(c.income_target, 2) as plan,
      coalesce(p.received, 0) as received,
      pg_catalog.round(coalesce(t.used, 0), 2) as used,
      coalesce(t.entries, 0) as entries
    from public.budget_cycles c
    left join lateral (
      select pg_catalog.sum(i.amount_received) as received from public.income_payments i
      where i.user_id = owner_id and i.received_on between c.start_date and c.end_date
    ) p on true
    left join lateral (
      select pg_catalog.sum(b.amount) as used, pg_catalog.count(*) as entries from public.budget_transactions b
      where b.user_id = owner_id and b.cycle_id = c.id
    ) t on true
    where c.user_id = owner_id
    order by c.start_date, c.end_date, c.id
  loop
    if month.income_mode <> 'variable' then
      carried := 0;
      previous_unlogged := false;
      starts_fresh := true;
      continue;
    end if;
    carried_in := coalesce(pg_catalog.round(month.carried_in_confirmed, 2), carried);
    available := carried_in + month.received;
    this_month := least(month.plan, available);
    left_now := available - month.used;
    carried := greatest(0, left_now);
    months := months || pg_catalog.jsonb_build_object(
      'cycle_id', month.id, 'start_date', month.start_date, 'end_date', month.end_date,
      'plan_income', month.plan, 'cycle_income', this_month,
      'carried_in', carried_in,
      'carried_in_confirmed', month.carried_in_confirmed,
      'starts_fresh', starts_fresh,
      'entries', month.entries,
      'carried_in_unconfirmed', month.carried_in_confirmed is null and previous_unlogged and carried_in > 0,
      'received', month.received, 'available', available, 'buffer', available - this_month,
      'used', month.used, 'left_now', left_now, 'carried_out', carried);
    previous_unlogged := month.entries = 0;
    starts_fresh := false;
  end loop;

  return pg_catalog.jsonb_build_object(
    'revision', coalesce((select r.revision from public.budget_history_revisions r where r.user_id = owner_id), 0)::text,
    'months', months);
end;
$$;
revoke all on function budget_history_private.variable_income_state(uuid) from public, anon, authenticated, service_role;

create function public.read_variable_income_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode = '42501'; end if;
  return budget_history_private.variable_income_state(auth.uid());
end;
$$;
revoke all on function public.read_variable_income_state() from public, anon, service_role;
grant execute on function public.read_variable_income_state() to authenticated;

-- For the AI functions, which run on the server for one signed-in person at a time.
create function public.read_variable_income_state_for(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select budget_history_private.variable_income_state(p_user_id);
$$;
revoke all on function public.read_variable_income_state_for(uuid) from public, anon, authenticated;
grant execute on function public.read_variable_income_state_for(uuid) to service_role;

-- The functions below are copied from their latest versions. Only the varying-pay lines are new.

-- From 20261231150000: no Savings deposit for varying-pay months.
create or replace function public.advance_due_budget_cycles(p_expected_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  accra_today date := pg_catalog.timezone('Africa/Accra', pg_catalog.now())::date;
  source_cycle public.budget_cycles%rowtype;
  next_cycle public.budget_cycles%rowtype;
  cycle_id uuid;
  next_start date;
  next_end date;
  future_start date;
  cycle_days integer;
  duration_months integer;
  monthly_net numeric;
  cycle_income numeric;
  spending numeric;
  entries bigint;
  savings_amount numeric;
  current_revision bigint;
  inserted_revision bigint;
  deposit_id uuid;
  deposit_amount numeric;
  has_existing_deposit boolean := false;
  is_new_cycle boolean;
  category_ids jsonb;
  remaining_categories boolean;
  inserted_categories integer;
  latest_cycle public.budget_cycles%rowtype;
  transition_count integer := 0;
  loop_count integer := 0;
  has_more boolean := false;
  transitions jsonb := '[]'::jsonb;
begin
  if owner_id is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_expected_user_id is null or p_expected_user_id is distinct from owner_id then
    raise exception 'budget cycle owner does not match session' using errcode = '42501';
  end if;
  perform 1 from auth.users u where u.id=owner_id for key share;
  if not found then raise exception 'authenticated owner no longer exists' using errcode='42501'; end if;
  -- A phone that has not synced yet may still think automation is on. The account decides.
  if exists (select from public.profiles p where p.id = owner_id
      and p.budget_engine_mode in ('recommend_only', 'manual_off')) then
    return pg_catalog.jsonb_build_object('transition_count', 0, 'has_more', false, 'transitions', '[]'::jsonb);
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('budget-cycle-writers', 0));

  while loop_count < 24 loop
    loop_count := loop_count + 1;
    select c.* into latest_cycle
    from public.budget_cycles c
    where c.user_id = owner_id
    order by c.start_date desc, c.end_date desc, c.id desc
    limit 1;
    if not found then exit; end if;
    if latest_cycle.end_date < accra_today then
      source_cycle := latest_cycle;
    else
      -- A successor or future cycle may already be saved. Close only the
      -- newest expired cycle before it, never walk old history backward.
      select c.* into source_cycle
      from public.budget_cycles c
      where c.user_id=owner_id
        and c.start_date < latest_cycle.start_date
        and c.end_date < latest_cycle.start_date
        and c.end_date < accra_today
      order by c.start_date desc,c.id desc
      limit 1;
      if not found then exit; end if;
    end if;
    select c.* into latest_cycle from public.budget_cycles c
    where c.id=latest_cycle.id and c.user_id=owner_id for update;
    if not found then exit; end if;
    select c.* into source_cycle
    from public.budget_cycles c
    where c.id=source_cycle.id and c.user_id=owner_id
    for update;
    if not found then exit; end if;
    if source_cycle.end_date >= accra_today
       or (source_cycle.id <> latest_cycle.id and source_cycle.end_date >= latest_cycle.start_date) then
      exit;
    end if;

    -- A committed transition is replay-safe even if the client lost the reply.
    if exists (
      select from public.budget_cycle_transition_receipts r
      where r.user_id = owner_id and r.source_cycle_id = source_cycle.id
    ) then
      exit;
    end if;

    next_start := source_cycle.end_date + 1;
    select c.* into next_cycle
    from public.budget_cycles c
    where c.user_id = owner_id and c.start_date = next_start
    order by c.end_date desc, c.id desc
    limit 1
    for update;
    is_new_cycle := not found;

    insert into public.budget_history_revisions(user_id, revision)
    values (owner_id, 1) on conflict (user_id) do nothing;
    select r.revision into current_revision
    from public.budget_history_revisions r
    where r.user_id = owner_id
    for update;

    cycle_days := (source_cycle.end_date - source_cycle.start_date) + 1;
    if cycle_days <= 0 then raise exception 'invalid source cycle duration' using errcode = '22023'; end if;
    select coalesce(pg_catalog.sum(t.amount), 0), pg_catalog.count(*) into spending, entries
    from public.budget_transactions t
    where t.user_id = owner_id and t.cycle_id = source_cycle.id;
    select d.id,d.amount into deposit_id,deposit_amount
    from public.vault_deposits d
    where d.user_id=owner_id and d.source='cycle_rollover' and d.source_cycle_id=source_cycle.id
    for update;
    has_existing_deposit := found;
    if found then
      monthly_net := null;
      cycle_income := null;
      spending := null;
      savings_amount := pg_catalog.round(deposit_amount,2);
    elsif source_cycle.income_mode = 'variable' then
      -- Money left over stays in the budget to cover months when less comes in.
      monthly_net := null;
      cycle_income := null;
      savings_amount := 0;
    elsif entries = 0 then
      -- Nothing was logged, so what was left over is unknown. Never record a
      -- whole salary as saved because someone was away from the app.
      monthly_net := null;
      cycle_income := null;
      savings_amount := 0;
    else
      monthly_net := budget_history_private.monthly_net_income_for_budget(owner_id, accra_today);
      cycle_income := monthly_net * cycle_days / 30.44;
      savings_amount := pg_catalog.round(greatest(0, cycle_income - spending), 2);
    end if;

    if is_new_cycle then
      if cycle_days > 14 then
        duration_months := greatest(1, pg_catalog.floor(cycle_days / 30.44 + 0.5)::integer);
        next_end := ((next_start + pg_catalog.make_interval(months => duration_months))::date - 1);
      else
        next_end := next_start + cycle_days - 1;
      end if;

      -- Shorten a generated bridge cycle only when needed to preserve an
      -- already-saved future cycle; the next pass will reuse that cycle.
      select pg_catalog.min(c.start_date) into future_start
      from public.budget_cycles c
      where c.user_id = owner_id
        and c.start_date > next_start
        and c.start_date <= next_end;
      if future_start is not null then next_end := future_start - 1; end if;
      if next_end < next_start then raise exception 'could not bridge to the next saved budget cycle' using errcode = '23P01'; end if;

      cycle_id := gen_random_uuid();
      insert into public.budget_cycles(
        id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct,
        rollover_from_previous,reallocation_applied,reallocation_reason,created_at,updated_at
      ) values (
        cycle_id,owner_id,next_start,next_end,source_cycle.payday_day,
        source_cycle.needs_pct,source_cycle.wants_pct,source_cycle.savings_pct,
        pg_catalog.jsonb_build_object('needs',0,'wants',0,'savings',savings_amount),
        false,null,pg_catalog.now(),pg_catalog.now()
      ) returning * into next_cycle;

      select coalesce(pg_catalog.jsonb_object_agg(c.id::text, gen_random_uuid()::text), '{}'::jsonb)
      into category_ids
      from public.budget_categories c
      where c.user_id=owner_id and c.cycle_id=source_cycle.id and not c.is_archived;

      insert into public.budget_categories(
        id,user_id,cycle_id,bucket,name,limit_amount,created_at,updated_at,is_custom,
        parent_id,sort_order,suggested_limit,is_archived,manual_override,icon
      )
      select (category_ids ->> c.id::text)::uuid,owner_id,next_cycle.id,c.bucket,c.name,c.limit_amount,
        pg_catalog.now(),pg_catalog.now(),c.is_custom,null,c.sort_order,c.suggested_limit,false,c.manual_override,c.icon
      from public.budget_categories c
      where c.user_id=owner_id and c.cycle_id=source_cycle.id and not c.is_archived
        and (c.parent_id is null or category_ids ->> c.parent_id::text is null);

      remaining_categories := true;
      while remaining_categories loop
        insert into public.budget_categories(
          id,user_id,cycle_id,bucket,name,limit_amount,created_at,updated_at,is_custom,
          parent_id,sort_order,suggested_limit,is_archived,manual_override,icon
        )
        select (category_ids ->> c.id::text)::uuid,owner_id,next_cycle.id,c.bucket,c.name,c.limit_amount,
          pg_catalog.now(),pg_catalog.now(),c.is_custom,(category_ids ->> c.parent_id::text)::uuid,
          c.sort_order,c.suggested_limit,false,c.manual_override,c.icon
        from public.budget_categories c
        where c.user_id=owner_id and c.cycle_id=source_cycle.id and not c.is_archived
          and c.parent_id is not null
          and not exists (select from public.budget_categories already where already.id=(category_ids ->> c.id::text)::uuid)
          and exists (select from public.budget_categories parent where parent.id=(category_ids ->> c.parent_id::text)::uuid);
        get diagnostics inserted_categories = row_count;
        if inserted_categories = 0 then
          select exists(
            select from public.budget_categories c
            where c.user_id=owner_id and c.cycle_id=source_cycle.id and not c.is_archived
              and not exists (select from public.budget_categories already where already.id=(category_ids ->> c.id::text)::uuid)
          ) into remaining_categories;
          if remaining_categories then raise exception 'budget category hierarchy is invalid' using errcode='23503'; end if;
        end if;
      end loop;
    else
      cycle_id := next_cycle.id;
      if not has_existing_deposit then
        update public.budget_cycles c
        set rollover_from_previous = pg_catalog.jsonb_build_object('needs',0,'wants',0,'savings',savings_amount),
            updated_at = pg_catalog.now()
        where c.id = next_cycle.id and c.user_id = owner_id
        returning * into next_cycle;
      end if;
    end if;

    if has_existing_deposit then
      null; -- Keep the already committed close-time Savings amount.
    elsif savings_amount > 0 then
      deposit_id := gen_random_uuid();
      insert into budget_history_private.rollover_write_authorizations(backend_pid,transaction_id,deposit_id,user_id)
      values (pg_catalog.pg_backend_pid(), pg_catalog.txid_current(), deposit_id, owner_id);
      insert into public.vault_deposits(id,user_id,source,amount,source_cycle_id,note,deposited_at,created_at)
      values (
        deposit_id,owner_id,'cycle_rollover',savings_amount,source_cycle.id,
        'Cycle ' || source_cycle.start_date::text || ' – ' || source_cycle.end_date::text,
        (source_cycle.end_date + 1)::timestamp at time zone 'Africa/Accra',pg_catalog.now()
      );
    end if;

    insert into public.budget_cycle_transition_receipts(
      user_id,source_cycle_id,next_cycle_id,source_days,monthly_net_income,
      prorated_income,spending_snapshot,savings_snapshot,preserved_existing_savings
    ) values (
      owner_id,source_cycle.id,next_cycle.id,cycle_days,monthly_net,cycle_income,spending,savings_amount,has_existing_deposit
    );
    transition_count := transition_count + 1;
    transitions := transitions || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'source_cycle_id',source_cycle.id,
      'next_cycle_id',next_cycle.id,
      'start_date',next_cycle.start_date,
      'end_date',next_cycle.end_date,
      'cycle_days',cycle_days,
      'prorated_income',cycle_income,
      'spending_snapshot',spending,
      'savings_snapshot',savings_amount,
      'created_cycle',is_new_cycle
    ));
    if next_cycle.end_date >= accra_today then exit; end if;
  end loop;

  with latest as (
    select c.* from public.budget_cycles c where c.user_id=owner_id
    order by c.start_date desc,c.end_date desc,c.id desc limit 1
  ), pending_source as (
    select c.id from public.budget_cycles c cross join latest l
    where c.user_id=owner_id and c.end_date < accra_today
      and ((l.end_date < accra_today and c.id=l.id)
        or (l.end_date >= accra_today and c.start_date < l.start_date and c.end_date < l.start_date))
    order by c.start_date desc,c.id desc limit 1
  )
  select exists(select from pending_source s where not exists(
    select from public.budget_cycle_transition_receipts r
    where r.user_id=owner_id and r.source_cycle_id=s.id
  )) into has_more;
  return pg_catalog.jsonb_build_object(
    'transition_count',transition_count,
    'has_more',has_more,
    'transitions',transitions
  );
end;
$$;

-- From 20261231150000: the Savings list leaves out varying-pay months.
create or replace function public.read_cycle_rollovers()
returns table (
  source_cycle_id uuid, source_start date, source_end date, next_start date,
  amount numeric, nothing_logged boolean, recorded_at timestamptz,
  undone_at timestamptz, can_undo boolean
)
language sql stable security definer set search_path = '' as $$
  select r.source_cycle_id, s.start_date, s.end_date, n.start_date,
    r.savings_snapshot,
    r.monthly_net_income is null,
    r.recorded_at, r.undone_at,
    r.undone_at is null and r.savings_snapshot > 0 and r.recorded_at > pg_catalog.now() - interval '30 days'
  from public.budget_cycle_transition_receipts r
  join public.budget_cycles s on s.id = r.source_cycle_id
  join public.budget_cycles n on n.id = r.next_cycle_id
  where r.user_id = (select auth.uid()) and not r.preserved_existing_savings
    and s.income_mode = 'fixed'
  order by r.recorded_at desc, s.end_date desc
  limit 24
$$;

-- From 20261224090000: refuses varying-pay months.
CREATE OR REPLACE FUNCTION public.insert_budget_rollover_deposit(p_expected_revision bigint, p_expected_income_revision bigint, p_id uuid, p_source_cycle_id uuid, p_amount numeric, p_disposable_income numeric, p_note text DEFAULT NULL::text, p_deposited_at timestamp with time zone DEFAULT now(), p_created_at timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  owner_id uuid := auth.uid();
  cycle_owner uuid;
  cycle_income_mode text;
  current_revision bigint;
  current_income_revision bigint;
  inserted_revision bigint;
  spent numeric;
  expected_amount numeric;
  existing public.vault_deposits%rowtype;
begin
  if owner_id is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_expected_income_revision is null or p_expected_income_revision < 0
     or p_id is null or p_source_cycle_id is null
     or p_amount is null or p_disposable_income is null or p_disposable_income <= 0
     or p_amount::text in ('NaN','Infinity','-Infinity')
     or p_disposable_income::text in ('NaN','Infinity','-Infinity')
     or p_amount < 0 or p_amount > 1000000000000
     or p_disposable_income > 1000000000000 then
    raise exception 'invalid rollover deposit' using errcode = '22023';
  end if;

  -- Cycle writers take this row before advancing the same owner's revision.
  select c.user_id,c.income_mode into cycle_owner,cycle_income_mode from public.budget_cycles c
    where c.id=p_source_cycle_id and c.user_id=owner_id for update;
  if not found or cycle_owner is distinct from owner_id then
    raise exception 'unknown budget cycle' using errcode = '22023';
  end if;
  -- 22023 tells the app to stop retrying. Older apps do not know about varying pay.
  if cycle_income_mode = 'variable' then
    raise exception 'varying-pay months keep leftover money in the budget' using errcode = '22023';
  end if;

  -- A lost response may be retried after unrelated history changes. Confirm
  -- the stable attempted row before checking a revision for a new insert.
  select d.* into existing from public.vault_deposits d
    where d.user_id=owner_id and d.id=p_id for update;
  if found then
    if existing.source='cycle_rollover' and existing.source_cycle_id=p_source_cycle_id
       and round(existing.amount,2)=round(p_amount,2) then
      return jsonb_build_object('id',existing.id,'source_cycle_id',existing.source_cycle_id,
        'amount',existing.amount,'revision',p_expected_revision,'outcome','already_recorded');
    end if;
    raise exception 'rollover deposit id already belongs to another write' using errcode = '23505';
  end if;

  insert into budget_history_private.rollover_income_revisions(user_id,revision)
    values(owner_id,0) on conflict(user_id) do nothing;
  select r.revision into current_income_revision from budget_history_private.rollover_income_revisions r
    where r.user_id=owner_id for update;
  if current_income_revision <> p_expected_income_revision then
    raise sqlstate 'PGRST' using
      message = '{"code":"40001","message":"income changed while verifying the rollover","details":null,"hint":null}',
      detail = '{"status":409,"headers":{}}';
  end if;

  insert into public.budget_history_revisions(user_id,revision)
    values(owner_id,1) on conflict(user_id) do nothing returning revision into inserted_revision;
  select r.revision into current_revision from public.budget_history_revisions r
    where r.user_id=owner_id for update;
  if (inserted_revision is null and current_revision <> p_expected_revision)
     or (inserted_revision is not null and p_expected_revision <> 0) then
    raise sqlstate 'PGRST' using
      message = '{"code":"40001","message":"budget history revision changed","details":null,"hint":null}',
      detail = '{"status":409,"headers":{}}';
  end if;

  select coalesce(sum(t.amount),0) into spent from public.budget_transactions t
    where t.user_id=owner_id and t.cycle_id=p_source_cycle_id;
  expected_amount := round(greatest(0,round(p_disposable_income,2)-spent),2);
  if round(p_amount,2) <> expected_amount then
    raise sqlstate 'PGRST' using
      message = '{"code":"40001","message":"rollover amount does not match current cycle spending","details":null,"hint":null}',
      detail = '{"status":409,"headers":{}}';
  end if;

  select d.* into existing from public.vault_deposits d
    where d.user_id=owner_id and d.source='cycle_rollover' and d.source_cycle_id=p_source_cycle_id;
  if found then
    if round(existing.amount,2) <> expected_amount then
      raise sqlstate 'PGRST' using
      message = '{"code":"40001","message":"rollover deposit already exists with a different amount","details":null,"hint":null}',
      detail = '{"status":409,"headers":{}}';
    end if;
    return jsonb_build_object('id',existing.id,'source_cycle_id',p_source_cycle_id,
      'amount',existing.amount,'revision',p_expected_revision,'outcome','already_recorded');
  end if;

  insert into budget_history_private.rollover_write_authorizations(
    backend_pid,transaction_id,deposit_id,user_id
  ) values (pg_backend_pid(),txid_current(),p_id,owner_id);
  insert into public.vault_deposits(id,user_id,source,amount,source_cycle_id,note,deposited_at,created_at)
    values(p_id,owner_id,'cycle_rollover',expected_amount,p_source_cycle_id,p_note,p_deposited_at,p_created_at);
  return jsonb_build_object('id',p_id,'source_cycle_id',p_source_cycle_id,
    'amount',expected_amount,'revision',p_expected_revision,'outcome','inserted');
end;
$function$;

-- From 20261225090000: also clears payments. Pay settings are kept, like the saved salary.
create or replace function public.reset_budget(
  p_user_id uuid,
  p_intent_uuid uuid,
  p_remove_profile boolean default false,
  p_before timestamptz default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_before timestamptz := coalesce(p_before, 'infinity'::timestamptz);
begin
  if v_user is null or p_user_id is distinct from v_user then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_intent_uuid is not null then
    insert into budget_history_private.reset_receipts (user_id, intent_uuid)
    values (v_user, p_intent_uuid)
    on conflict do nothing;
    if not found then return; end if;
  end if;

  delete from public.debt_payments p
  where p.user_id = v_user and (
    p.created_at <= v_before
    or exists (select 1 from public.debts d where d.id = p.debt_id and d.created_at <= v_before)
    or exists (select 1 from public.budget_cycles c where c.id = p.cycle_id and c.created_at <= v_before)
  );
  delete from public.budget_transactions t
  where t.user_id = v_user and (
    t.created_at <= v_before
    or exists (select 1 from public.debts d where d.id = t.debt_id and d.created_at <= v_before)
  );
  delete from public.debts where user_id = v_user and created_at <= v_before;
  delete from public.spending_patterns where user_id = v_user and created_at <= v_before;
  delete from public.budget_adjustments_log where user_id = v_user and created_at <= v_before;
  delete from public.vault_deposits where user_id = v_user and created_at <= v_before;
  delete from public.budget_categories where user_id = v_user and created_at <= v_before;
  delete from public.budget_cycles where user_id = v_user and created_at <= v_before;
  delete from public.income_sources where user_id = v_user and created_at <= v_before;
  delete from public.income_payments where user_id = v_user and created_at <= v_before;
  delete from public.savings_goals where user_id = v_user and created_at <= v_before;
  delete from public.utility_logs where user_id = v_user and created_at <= v_before;
  delete from public.recurring_expenses where user_id = v_user and created_at <= v_before;

  -- A budget created after an old reset request keeps its profile settings.
  if not exists (select 1 from public.budget_cycles where user_id = v_user) then
    if p_remove_profile then
      delete from public.profiles where id = v_user;
    else
      update public.profiles set payday_day = null where id = v_user;
    end if;
  end if;
end;
$$;

commit;
