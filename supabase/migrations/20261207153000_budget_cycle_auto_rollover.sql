-- Create due budget cycles and their Savings rollover atomically. The client
-- supplies only its expected owner; income, spending, and the date boundary
-- are read by the server under the owner's budget-history revision lock.

create table public.budget_cycle_transition_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_cycle_id uuid not null references public.budget_cycles(id) on delete cascade,
  next_cycle_id uuid not null references public.budget_cycles(id) on delete cascade,
  source_days integer not null check (source_days > 0),
  monthly_net_income numeric check (monthly_net_income >= 0),
  prorated_income numeric check (prorated_income >= 0),
  spending_snapshot numeric check (spending_snapshot >= 0),
  savings_snapshot numeric not null check (savings_snapshot >= 0),
  preserved_existing_savings boolean not null default false,
  recorded_at timestamptz not null default now(),
  primary key (user_id, source_cycle_id),
  unique (user_id, next_cycle_id)
);
alter table public.budget_cycle_transition_receipts enable row level security;
revoke all on table public.budget_cycle_transition_receipts from public, anon, authenticated, service_role;
comment on table public.budget_cycle_transition_receipts is
  'Private idempotency and close-time calculation receipt for automatic budget-cycle transitions.';

-- Cycle inserts are rare; this shared lock serializes legacy new-cycle writes
-- with automatic transitions before either sees a date gap.
create function budget_history_private.lock_budget_cycle_writers()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('budget-cycle-writers', 0));
  return null;
end;
$$;
revoke all on function budget_history_private.lock_budget_cycle_writers() from public, anon, authenticated, service_role;
create trigger budget_cycle_writer_lock
before insert on public.budget_cycles
for each statement execute function budget_history_private.lock_budget_cycle_writers();

create function budget_history_private.prevent_overlapping_budget_cycle_insert()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'budget cycle owner does not match session' using errcode='42501';
  end if;
  -- Upserts of an existing cycle also fire BEFORE INSERT. Leave those edits
  -- to their existing owner/date rules; this guard protects only new IDs.
  if exists(select from public.budget_cycles c where c.id=new.id and c.user_id=new.user_id) then
    return new;
  end if;
  if exists (
    select from public.budget_cycles c
    where c.user_id=new.user_id and c.id is distinct from new.id
      and c.start_date <= new.end_date and c.end_date >= new.start_date
  ) then
    raise exception 'budget cycle overlaps an existing cycle' using errcode='23P01';
  end if;
  return new;
end;
$$;
revoke all on function budget_history_private.prevent_overlapping_budget_cycle_insert() from public, anon, authenticated, service_role;
create trigger budget_cycle_no_overlapping_insert
before insert on public.budget_cycles
for each row execute function budget_history_private.prevent_overlapping_budget_cycle_insert();

-- Match the app's monthly net-income calculation without trusting a client
-- supplied rollover amount. If deductions apply, require a current verified
-- monthly Ghana tax rule rather than using a stale or bundled fallback.
create function budget_history_private.monthly_net_income_for_budget(
  p_user_id uuid,
  p_as_of date
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  income_source record;
  tax_rule record;
  bracket jsonb;
  bracket_count integer;
  bracket_index integer;
  gross_cents numeric;
  ssnit_cents numeric;
  chargeable_cents numeric;
  remaining_cents numeric;
  band_width_cents numeric;
  rate numeric;
  previous_rate numeric := -1;
  rate_units numeric;
  paye_numerator numeric;
  paye_cents numeric;
  net_cents numeric;
  monthly_net numeric := 0;
  bracket_is_open boolean;
begin
  for income_source in
    select i.type, i.amount, i.apply_deductions
    from public.income_sources i
    where i.user_id = p_user_id
    order by i.id
  loop
    if income_source.type = 'primary' and income_source.apply_deductions then
      select t.employee_ssnit_rate, t.ssnit_monthly_cap, t.paye_brackets,
             t.bracket_period, t.rule_version, t.source_url, t.validated_at
      into tax_rule
      from public.tax_config t
      where t.country = 'ghana'
        and t.status = 'active'
        and t.effective_from <= p_as_of
        and t.validated_at is not null
        and t.validated_at <= pg_catalog.now()
        and nullif(pg_catalog.btrim(t.rule_version), '') is not null
        and (
          pg_catalog.lower(t.source_url) ~ '^https://([a-z0-9-]+[.])*gov[.]gh(/|$)'
          or pg_catalog.lower(t.source_url) ~ '^https://([a-z0-9-]+[.])*ssnit[.]org[.]gh(/|$)'
        )
      order by t.effective_from desc, t.updated_at desc
      limit 1
      for share;
      if not found or tax_rule.bracket_period is distinct from 'monthly' then
        raise exception 'verified current Ghana tax rules are unavailable for automatic budget rollover' using errcode = '55000';
      end if;
      if pg_catalog.jsonb_typeof(tax_rule.paye_brackets) is distinct from 'array'
         or pg_catalog.jsonb_array_length(tax_rule.paye_brackets) = 0
         or tax_rule.employee_ssnit_rate < 0 or tax_rule.employee_ssnit_rate > 1
         or tax_rule.ssnit_monthly_cap <= 0 then
        raise exception 'active Ghana tax rule is malformed' using errcode = '22023';
      end if;

      gross_cents := pg_catalog.round(income_source.amount * 100);
      if gross_cents < 0 or gross_cents > 100000000000000 then
        raise exception 'income amount is outside the supported range' using errcode = '22003';
      end if;
      ssnit_cents := pg_catalog.floor((
        least(gross_cents, pg_catalog.round(tax_rule.ssnit_monthly_cap * 100))
          * pg_catalog.round(tax_rule.employee_ssnit_rate * 1000000) + 500000
      ) / 1000000);
      chargeable_cents := greatest(0, gross_cents - ssnit_cents);
      remaining_cents := chargeable_cents;
      paye_numerator := 0;
      bracket_count := pg_catalog.jsonb_array_length(tax_rule.paye_brackets);
      bracket_index := 0;
      bracket_is_open := false;
      previous_rate := -1;

      for bracket in select value from pg_catalog.jsonb_array_elements(tax_rule.paye_brackets)
      loop
        bracket_index := bracket_index + 1;
        if pg_catalog.jsonb_typeof(bracket -> 'rate') is distinct from 'number'
           or not (bracket ? 'band_width') then
          raise exception 'active Ghana tax bracket is malformed' using errcode = '22023';
        end if;
        rate := (bracket ->> 'rate')::numeric;
        if rate < 0 or rate > 1 or rate < previous_rate then
          raise exception 'active Ghana tax bracket rate is invalid' using errcode = '22023';
        end if;
        previous_rate := rate;
        rate_units := pg_catalog.round(rate * 1000000);

        if pg_catalog.jsonb_typeof(bracket -> 'band_width') = 'null' then
          if bracket_index <> bracket_count then
            raise exception 'only the last Ghana tax bracket may be open ended' using errcode = '22023';
          end if;
          band_width_cents := remaining_cents;
          bracket_is_open := true;
        else
          if pg_catalog.jsonb_typeof(bracket -> 'band_width') is distinct from 'number' then
            raise exception 'active Ghana tax bracket width is invalid' using errcode = '22023';
          end if;
          band_width_cents := pg_catalog.round((bracket ->> 'band_width')::numeric * 100);
          if band_width_cents <= 0 then
            raise exception 'active Ghana tax bracket width must be positive' using errcode = '22023';
          end if;
        end if;
        if remaining_cents > 0 then
          paye_numerator := paye_numerator + least(remaining_cents, band_width_cents) * rate_units;
          remaining_cents := greatest(0, remaining_cents - band_width_cents);
        end if;
      end loop;
      if not bracket_is_open or remaining_cents > 0 then
        raise exception 'active Ghana tax brackets do not cover the full salary range' using errcode = '22023';
      end if;
      paye_cents := pg_catalog.floor((paye_numerator + 500000) / 1000000);
      net_cents := greatest(0, gross_cents - ssnit_cents - paye_cents);
      monthly_net := monthly_net + net_cents / 100;
    else
      monthly_net := monthly_net + income_source.amount;
    end if;
  end loop;
  return pg_catalog.round(monthly_net, 2);
end;
$$;
revoke all on function budget_history_private.monthly_net_income_for_budget(uuid, date) from public, anon, authenticated, service_role;

create function public.advance_due_budget_cycles(p_expected_user_id uuid)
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
    select coalesce(pg_catalog.sum(t.amount), 0) into spending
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
      select (category_ids ->> c.id::text)::uuid,owner_id,cycle_id,c.bucket,c.name,c.limit_amount,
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
        select (category_ids ->> c.id::text)::uuid,owner_id,cycle_id,c.bucket,c.name,c.limit_amount,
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
revoke all on function public.advance_due_budget_cycles(uuid) from public, anon, service_role;
grant execute on function public.advance_due_budget_cycles(uuid) to authenticated;
comment on function public.advance_due_budget_cycles(uuid) is
  'Creates due budget cycles sequentially for the authenticated owner and snapshots positive prorated cycle surplus into Savings.';
