-- Correct the category clone query after the initial local validation found
-- an ambiguous PL/pgSQL cycle_id reference. The replaced RPC otherwise keeps
-- the reviewed Rank 4 owner, locking, catch-up, and close-time semantics.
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
revoke all on function public.advance_due_budget_cycles(uuid) from public, anon, service_role;
grant execute on function public.advance_due_budget_cycles(uuid) to authenticated;
comment on function public.advance_due_budget_cycles(uuid) is
  'Creates due budget cycles sequentially for the authenticated owner and snapshots positive prorated cycle surplus into Savings.';
