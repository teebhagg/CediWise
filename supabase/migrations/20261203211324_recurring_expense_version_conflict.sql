-- Add optimistic concurrency to recurring updates. Existing rows start at 1;
-- legacy clients may continue direct updates, which advance the version.
alter table public.recurring_expenses add column version bigint not null default 1;

create function budget_history_private.advance_recurring_expense_version() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
revoke all on function budget_history_private.advance_recurring_expense_version() from public, anon, authenticated, service_role;
create trigger recurring_expenses_version before update on public.recurring_expenses
  for each row execute function budget_history_private.advance_recurring_expense_version();

-- Reuse the existing immutable, owner-scoped budget mutation receipt contract.
-- Recurring writes opt into version checks only for UPDATE; adds and deletes
-- remain on their existing queue path and legacy direct writes remain valid.
create or replace function budget_history_private.process_mutation_request() returns trigger
language plpgsql volatile security invoker set search_path = '' as $$
declare
  prior_hash bytea;
  payload jsonb := new.request_payload;
  target_table text;
  allowed text[];
  columns_sql text;
  values_sql text;
  assignments_sql text;
  conflict_sql text := '';
  affected bigint;
  target_exists boolean;
  reference_error text;
  expected_version bigint;
begin
  new.user_id := auth.uid();
  if new.user_id is null then raise exception 'authentication required' using errcode='42501'; end if;
  if new.intent_uuid is null or new.record_id is null or new.entity is null
    or new.entity not in ('transaction','category','recurring_expense')
    or new.operation is null or new.operation not in ('create','update','delete')
    or jsonb_typeof(payload) is distinct from 'object' then
    raise exception 'invalid budget mutation' using errcode='22023';
  end if;
  if new.entity='recurring_expense' and new.operation<>'update' then
    raise exception 'only recurring expense updates use the versioned mutation API' using errcode='22023';
  end if;
  if (payload ? 'user_id' and (payload->>'user_id')::uuid is distinct from new.user_id)
    or (payload ? 'id' and (payload->>'id')::uuid is distinct from new.record_id) then
    raise exception 'mutation identity mismatch' using errcode='22023';
  end if;
  select coalesce(jsonb_object_agg(k,case when jsonb_typeof(v)='number'
      then to_jsonb(trim_scale(v::numeric)) else v end),'{}') into payload from jsonb_each(payload) entry(k,v);
  new.payload_hash := sha256(convert_to(jsonb_build_array(new.entity,new.operation,new.record_id,payload)::text,'UTF8'));
  new.request_payload := null;
  payload := payload - 'id' - 'user_id';
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||':'||new.intent_uuid::text,0));
  select r.payload_hash into prior_hash from public.budget_mutation_receipts r
    where r.user_id=new.user_id and r.intent_uuid=new.intent_uuid;
  if found then
    if prior_hash <> new.payload_hash then raise exception 'budget mutation intent conflict' using errcode='22023'; end if;
    return null;
  end if;

  if (new.entity='transaction' and new.operation in ('update','delete') or new.entity='recurring_expense')
      and payload ? 'expected_version' then
    expected_version := (payload->>'expected_version')::bigint;
    payload := payload - 'expected_version';
    if expected_version is null or expected_version < 1 then
      raise exception 'invalid budget mutation fields' using errcode='22023';
    end if;
  elsif new.entity='recurring_expense' then
    raise exception 'recurring expense version is required' using errcode='22023';
  end if;

  if new.entity='transaction' then
    if (payload->>'amount')::numeric in ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)
      or not pg_input_is_valid(payload->>'amount','pg_catalog.float8') then
      raise exception 'transaction amount must be finite' using errcode='22023';
    end if;
    target_table := 'budget_transactions';
    allowed := array['cycle_id','bucket','category_id','amount','note','occurred_at','source','debt_id','created_at'];
  elsif new.entity='category' then
    target_table := 'budget_categories';
    allowed := array['cycle_id','bucket','name','limit_amount','is_custom','parent_id','sort_order',
      'suggested_limit','is_archived','manual_override','icon','created_at','updated_at'];
  else
    target_table := 'recurring_expenses';
    allowed := array['name','amount','frequency','bucket','category_id','end_date','is_active','auto_allocate'];
  end if;
  if (payload - allowed) <> '{}' or (new.operation='delete' and payload <> '{}')
    or (new.operation<>'delete' and payload='{}') then
    raise exception 'invalid budget mutation fields' using errcode='22023';
  end if;
  if new.operation='update' then
    execute format('select exists(select 1 from public.%I where id=$1 and user_id=$2)',target_table)
      into target_exists using new.record_id,new.user_id;
    if not target_exists then
      new.outcome := 'not_found';
      new.revision := public.read_budget_history_revision();
      return new;
    end if;
  end if;
  if (payload->>'cycle_id') is not null then
    perform 1 from public.budget_cycles where id=(payload->>'cycle_id')::uuid and user_id=new.user_id for share;
    if not found then reference_error := 'unknown budget cycle'; end if;
  end if;
  if reference_error is null and coalesce(payload->>'category_id',payload->>'parent_id') is not null then
    perform 1 from public.budget_categories where id=coalesce(payload->>'category_id',payload->>'parent_id')::uuid
      and user_id=new.user_id for share;
    if not found then reference_error := 'unknown budget category'; end if;
  end if;
  if reference_error is null and (payload->>'debt_id') is not null then
    perform 1 from public.debts where id=(payload->>'debt_id')::uuid and user_id=new.user_id for share;
    if not found then reference_error := 'unknown budget debt'; end if;
  end if;
  if reference_error is not null then
    if new.operation='update' then
      execute format('select exists(select 1 from public.%I where id=$1 and user_id=$2)',target_table)
        into target_exists using new.record_id,new.user_id;
      if not target_exists then
        new.outcome := 'not_found';
        new.revision := public.read_budget_history_revision();
        return new;
      end if;
    end if;
    raise exception '%', reference_error using errcode='22023';
  end if;

  if new.operation='delete' then
    execute format('delete from public.%I as target where target.id=$1 and target.user_id=$2%s',target_table,
      case when expected_version is null then '' else ' and target.version=$3' end)
      using new.record_id,new.user_id,expected_version;
  else
    select string_agg(format('%I',k),', ' order by k), string_agg(format('p.%I',k),', ' order by k),
      string_agg(format('%1$I = %2$s.%1$I',k,case new.operation when 'create' then 'excluded' else 'p' end),', ' order by k)
      into columns_sql,values_sql,assignments_sql from jsonb_object_keys(payload) keys(k);
    if new.operation='create' then
      conflict_sql := ' on conflict (id) do update set '||assignments_sql||' where target.user_id=$3';
      execute format('insert into public.%1$I as target (id,user_id,%2$s)
        select $2,$3,%3$s from jsonb_populate_record(null::public.%1$I,$1) p',target_table,columns_sql,values_sql)
        ||conflict_sql using payload,new.record_id,new.user_id;
    else
      execute format('update public.%1$I as target set %2$s from jsonb_populate_record(null::public.%1$I,$1) p
        where target.id=$2 and target.user_id=$3%3$s',target_table,assignments_sql,
        case when expected_version is null then '' else ' and target.version=$4' end)
        using payload,new.record_id,new.user_id,expected_version;
    end if;
  end if;
  get diagnostics affected = row_count;
  new.outcome := case affected when 1 then 'applied' else 'not_found' end;
  if affected = 0 and expected_version is not null then
    execute format('select exists(select 1 from public.%I where id=$1 and user_id=$2)',target_table)
      into target_exists using new.record_id,new.user_id;
    if target_exists then new.outcome := 'conflict'; end if;
  end if;
  new.revision := public.read_budget_history_revision();
  return new;
end;
$$;

