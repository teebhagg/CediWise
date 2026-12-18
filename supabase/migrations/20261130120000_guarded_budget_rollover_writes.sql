-- Serialize rollovers in the same source-cycle -> history-revision lock order
-- as cycle mutations, and prevent older clients from bypassing this RPC.
create table if not exists budget_history_private.rollover_write_authorizations (
  backend_pid integer not null,
  transaction_id bigint not null,
  deposit_id uuid not null,
  user_id uuid not null,
  primary key (backend_pid, transaction_id, deposit_id)
);
revoke all on table budget_history_private.rollover_write_authorizations from public, anon, authenticated, service_role;

-- Income and recurring-cost edits change the rollover baseline. Advance the
-- snapshot token so a second device cannot validate against stale setup data.
create trigger budget_history_income_revision after insert or update or delete on public.income_sources
  for each row execute function budget_history_private.advance_revision();
create trigger budget_history_recurring_revision after insert or update or delete on public.recurring_expenses
  for each row execute function budget_history_private.advance_revision();

create table if not exists budget_history_private.rollover_income_revisions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0)
);
revoke all on table budget_history_private.rollover_income_revisions from public, anon, authenticated, service_role;

create function budget_history_private.advance_rollover_income_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous_owner uuid;
  next_owner uuid;
begin
  if tg_op <> 'INSERT' then previous_owner := old.user_id; end if;
  if tg_op <> 'DELETE' then next_owner := new.user_id; end if;
  insert into budget_history_private.rollover_income_revisions as r (user_id,revision)
    select u.id,1 from auth.users u
    where u.id in (previous_owner,next_owner) order by u.id
  on conflict (user_id) do update set revision=r.revision+1;
  return null;
end;
$$;
revoke all on function budget_history_private.advance_rollover_income_revision() from public,anon,authenticated,service_role;
create trigger budget_rollover_income_revision after insert or update or delete on public.income_sources
  for each row execute function budget_history_private.advance_rollover_income_revision();

create function public.read_budget_rollover_income_revision() returns table(revision bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.revision from budget_history_private.rollover_income_revisions r
    where r.user_id=(select auth.uid())),0)
$$;
revoke all on function public.read_budget_rollover_income_revision() from public,anon,authenticated,service_role;
grant execute on function public.read_budget_rollover_income_revision() to authenticated;

create or replace function budget_history_private.require_guarded_rollover_write()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  authorized boolean;
begin
  if new.source <> 'cycle_rollover' then return new; end if;
  if tg_op = 'UPDATE' and new.source is not distinct from old.source
     and new.amount is not distinct from old.amount
     and new.source_cycle_id is not distinct from old.source_cycle_id
     and new.user_id is not distinct from old.user_id then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.source='cycle_rollover' and new.source='cycle_rollover'
     and old.source_cycle_id is not null and new.source_cycle_id is null
     and new.amount is not distinct from old.amount and new.user_id is not distinct from old.user_id
     and not exists (select from public.budget_cycles c where c.id=old.source_cycle_id) then
    -- Preserve the existing ON DELETE SET NULL behavior only when the parent
    -- cycle has already been deleted by its FK action.
    return new;
  end if;
  delete from budget_history_private.rollover_write_authorizations a
    where a.backend_pid=pg_backend_pid() and a.transaction_id=txid_current()
      and a.deposit_id=new.id and a.user_id=new.user_id
    returning true into authorized;
  if authorized is distinct from true then
    raise exception 'cycle rollover deposits must use the guarded budget API' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function budget_history_private.require_guarded_rollover_write() from public,anon,authenticated,service_role;
create trigger budget_history_guard_rollover_write
  before insert or update on public.vault_deposits
  for each row execute function budget_history_private.require_guarded_rollover_write();

-- Keep the UI-compatible binary total while exposing the exact NUMERIC ledger
-- sum used by the rollover writer, so the client preview rounds identically.
create or replace function public.read_budget_cycle_totals(p_cycle_ids uuid[], p_expected_revision bigint default null)
returns table (revision bigint, cycles jsonb)
language plpgsql stable security invoker set search_path = '' set extra_float_digits = 1 as $$
declare
  checked bigint := public.read_budget_history_revision(p_expected_revision);
begin
  if p_cycle_ids is null or exists (
    select from unnest(p_cycle_ids) id where not exists
      (select from public.budget_cycles c where c.id = id.id and c.user_id = (select auth.uid()))
  ) then raise exception 'unknown budget cycle' using errcode = '22023'; end if;

  return query
    with amounts as (
      select t.cycle_id,t.bucket,t.category_id,grouping(t.bucket,t.category_id) as level,
        budget_history_private.mobile_sum(
          budget_history_private.mobile_amount(t.amount) order by t.occurred_at desc,t.id) as amount,
        sum(t.amount) as exact_amount,count(*) as n
      from public.budget_transactions t
      where t.user_id = (select auth.uid()) and t.cycle_id = any(p_cycle_ids)
      group by grouping sets ((t.cycle_id),(t.cycle_id,t.bucket),(t.cycle_id,t.bucket,t.category_id))
    ), totals as (
      select cycle_id,max(amount) filter (where level=3) as total,
        max(exact_amount) filter (where level=3) as exact_total,
        max(n) filter (where level=3) as n,
        jsonb_build_object('needs',coalesce(max(amount) filter (where level=1 and bucket='needs'),0),
          'wants',coalesce(max(amount) filter (where level=1 and bucket='wants'),0),
          'savings',coalesce(max(amount) filter (where level=1 and bucket='savings'),0)) as buckets,
        jsonb_agg(jsonb_build_object('bucket',bucket,'category_id',category_id,'amount',amount,'count',n)
          order by bucket,category_id) filter (where level=0) as categories
      from amounts group by cycle_id
    )
    select checked, coalesce(jsonb_agg(jsonb_build_object('cycle_id', c.id,
      'total', coalesce(t.total,0),'exact_total',coalesce(t.exact_total,0)::text,
      'count', coalesce(t.n,0), 'buckets', coalesce(t.buckets,'{"needs":0,"wants":0,"savings":0}'),
      'categories', coalesce(t.categories,'[]')) order by c.start_date,c.id),'[]')
    from public.budget_cycles c left join totals t on t.cycle_id = c.id
    where c.user_id = (select auth.uid()) and c.id = any(p_cycle_ids);
end;
$$;
revoke all on function public.read_budget_cycle_totals(uuid[],bigint) from public,anon,authenticated,service_role;
grant execute on function public.read_budget_cycle_totals(uuid[],bigint) to authenticated;

drop function if exists public.insert_budget_rollover_deposit(bigint,uuid,uuid,numeric,numeric,text,timestamptz,timestamptz);
create function public.insert_budget_rollover_deposit(
  p_expected_revision bigint,
  p_expected_income_revision bigint,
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
  cycle_owner uuid;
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
  select c.user_id into cycle_owner from public.budget_cycles c
    where c.id=p_source_cycle_id and c.user_id=owner_id for update;
  if not found or cycle_owner is distinct from owner_id then
    raise exception 'unknown budget cycle' using errcode = '22023';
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
    raise exception 'income changed while verifying the rollover' using errcode = '40001';
  end if;

  insert into public.budget_history_revisions(user_id,revision)
    values(owner_id,1) on conflict(user_id) do nothing returning revision into inserted_revision;
  select r.revision into current_revision from public.budget_history_revisions r
    where r.user_id=owner_id for update;
  if (inserted_revision is null and current_revision <> p_expected_revision)
     or (inserted_revision is not null and p_expected_revision <> 0) then
    raise exception 'budget history revision changed' using errcode = '40001';
  end if;

  select coalesce(sum(t.amount),0) into spent from public.budget_transactions t
    where t.user_id=owner_id and t.cycle_id=p_source_cycle_id;
  expected_amount := round(greatest(0,round(p_disposable_income,2)-spent),2);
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

  insert into budget_history_private.rollover_write_authorizations(
    backend_pid,transaction_id,deposit_id,user_id
  ) values (pg_backend_pid(),txid_current(),p_id,owner_id);
  insert into public.vault_deposits(id,user_id,source,amount,source_cycle_id,note,deposited_at,created_at)
    values(p_id,owner_id,'cycle_rollover',expected_amount,p_source_cycle_id,p_note,p_deposited_at,p_created_at);
  return jsonb_build_object('id',p_id,'source_cycle_id',p_source_cycle_id,
    'amount',expected_amount,'revision',p_expected_revision,'outcome','inserted');
end;
$$;
revoke all on function public.insert_budget_rollover_deposit(bigint,bigint,uuid,uuid,numeric,numeric,text,timestamptz,timestamptz)
  from public,anon,service_role;
grant execute on function public.insert_budget_rollover_deposit(bigint,bigint,uuid,uuid,numeric,numeric,text,timestamptz,timestamptz)
  to authenticated;
