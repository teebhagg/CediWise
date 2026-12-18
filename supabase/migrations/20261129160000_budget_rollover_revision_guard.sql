-- Bind cycle rollover deposits to the exact budget history revision used to
-- calculate them. The revision row lock serializes this write with history
-- mutation triggers, so spending cannot change between validation and insert.
create function public.insert_budget_rollover_deposit(
  p_expected_revision bigint,
  p_id uuid,
  p_source_cycle_id uuid,
  p_amount numeric,
  p_disposable_income numeric,
  p_note text default null,
  p_deposited_at timestamptz default now(),
  p_created_at timestamptz default now()
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  current_revision bigint;
  inserted_revision bigint;
  spent numeric;
  expected_amount numeric;
  existing public.vault_deposits%rowtype;
begin
  if owner_id is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_id is null or p_source_cycle_id is null
     or p_amount is null or p_disposable_income is null or p_disposable_income <= 0
     or p_amount::text in ('NaN','Infinity','-Infinity')
     or p_disposable_income::text in ('NaN','Infinity','-Infinity')
     or p_amount < 0 or p_amount > 1000000000000
     or p_disposable_income > 1000000000000 then
    raise exception 'invalid rollover deposit' using errcode = '22023';
  end if;

  -- Revision zero is implicit for owners with no budget history mutations.
  -- If this call creates the row, accept only that implicit zero snapshot.
  insert into public.budget_history_revisions(user_id,revision)
    values(owner_id,1) on conflict(user_id) do nothing returning revision into inserted_revision;
  select r.revision into current_revision from public.budget_history_revisions r
    where r.user_id=owner_id for update;
  if (inserted_revision is null and current_revision <> p_expected_revision)
     or (inserted_revision is not null and p_expected_revision <> 0) then
    raise exception 'budget history revision changed' using errcode = '40001';
  end if;

  if not exists(select from public.budget_cycles c where c.id=p_source_cycle_id and c.user_id=owner_id) then
    raise exception 'unknown budget cycle' using errcode = '22023';
  end if;
  select coalesce(sum(t.amount),0) into spent from public.budget_transactions t
    where t.user_id=owner_id and t.cycle_id=p_source_cycle_id;
  expected_amount := round(greatest(0,p_disposable_income-spent),2);
  if round(p_amount,2) <> expected_amount then
    raise exception 'rollover amount does not match current cycle spending' using errcode = '40001';
  end if;

  select d.* into existing from public.vault_deposits d
    where d.user_id=owner_id and d.source='cycle_rollover' and d.source_cycle_id=p_source_cycle_id;
  if found then
    if round(existing.amount,2) <> expected_amount then
      raise exception 'rollover deposit already exists with a different amount' using errcode = '40001';
    end if;
    return jsonb_build_object('id',existing.id,'source_cycle_id',p_source_cycle_id,
      'amount',existing.amount,'revision',p_expected_revision,'outcome','already_recorded');
  end if;

  insert into public.vault_deposits(id,user_id,source,amount,source_cycle_id,note,deposited_at,created_at)
    values(p_id,owner_id,'cycle_rollover',expected_amount,p_source_cycle_id,p_note,p_deposited_at,p_created_at);
  return jsonb_build_object('id',p_id,'source_cycle_id',p_source_cycle_id,
    'amount',expected_amount,'revision',p_expected_revision,'outcome','inserted');
end;
$$;
revoke all on function public.insert_budget_rollover_deposit(bigint,uuid,uuid,numeric,numeric,text,timestamptz,timestamptz)
  from public,anon,service_role;
grant execute on function public.insert_budget_rollover_deposit(bigint,uuid,uuid,numeric,numeric,text,timestamptz,timestamptz)
  to authenticated;
