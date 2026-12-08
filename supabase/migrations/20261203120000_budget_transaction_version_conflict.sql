-- Version expenses so a stale edit is refused instead of silently overwriting a
-- newer one. Additive: clients that send no expected_version behave as before.
-- Apply before shipping an app build that sends expected_version.

alter table public.budget_transactions add column version bigint not null default 1;

create function budget_history_private.advance_transaction_version() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
revoke all on function budget_history_private.advance_transaction_version() from public, anon, authenticated, service_role;

create trigger budget_transaction_version before update on public.budget_transactions
  for each row execute function budget_history_private.advance_transaction_version();

alter table public.budget_mutation_receipts drop constraint budget_mutation_receipts_outcome_check;
alter table public.budget_mutation_receipts add constraint budget_mutation_receipts_outcome_check
  check (outcome in ('applied','not_found','conflict'));

create or replace function budget_history_private.transaction_json(p_transaction public.budget_transactions)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', p_transaction.id, 'user_id', p_transaction.user_id, 'cycle_id', p_transaction.cycle_id,
    'bucket', p_transaction.bucket, 'category_id', p_transaction.category_id, 'amount', p_transaction.amount,
    'note', p_transaction.note, 'occurred_at', p_transaction.occurred_at, 'source', p_transaction.source,
    'debt_id', p_transaction.debt_id, 'created_at', p_transaction.created_at, 'version', p_transaction.version
  )
$$;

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
  if new.intent_uuid is null or new.record_id is null or new.entity is null or new.entity not in ('transaction','category')
    or new.operation is null or new.operation not in ('create','update','delete') or jsonb_typeof(payload) is distinct from 'object' then
    raise exception 'invalid budget mutation' using errcode='22023';
  end if;
  if (payload ? 'user_id' and (payload->>'user_id')::uuid is distinct from new.user_id)
    or (payload ? 'id' and (payload->>'id')::uuid is distinct from new.record_id) then
    raise exception 'mutation identity mismatch' using errcode='22023';
  end if;
  -- Strip insignificant numeric zeroes before hashing; JSONB already normalizes key order.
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
    return null; -- immutable receipt already exists, even if the target changed or disappeared
  end if;

  -- Optimistic concurrency, opted into by clients that read a version. Part of the
  -- request hash above, but not a column, so remove it before the allowlist.
  if new.entity='transaction' and new.operation='update' and payload ? 'expected_version' then
    expected_version := (payload->>'expected_version')::bigint;
    payload := payload - 'expected_version';
    if expected_version is null or expected_version < 1 then
      raise exception 'invalid budget mutation fields' using errcode='22023';
    end if;
  end if;

  if new.entity='transaction' then
    if (payload->>'amount')::numeric in ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)
      or not pg_input_is_valid(payload->>'amount','pg_catalog.float8') then
      raise exception 'transaction amount must be finite' using errcode='22023';
    end if;
    target_table := 'budget_transactions';
    allowed := array['cycle_id','bucket','category_id','amount','note','occurred_at','source','debt_id','created_at'];
  else
    target_table := 'budget_categories';
    allowed := array['cycle_id','bucket','name','limit_amount','is_custom','parent_id','sort_order',
      'suggested_limit','is_archived','manual_override','icon','created_at','updated_at'];
  end if;
  if (payload - allowed) <> '{}' or (new.operation='delete' and payload <> '{}')
    or (new.operation<>'delete' and payload='{}') then
    raise exception 'invalid budget mutation fields' using errcode='22023';
  end if;
  -- A queued edit can outlive both its target and its referenced category or
  -- cycle. Record the terminal result before validating those references.
  -- Leave the row unlocked so parent-reference locks retain their existing
  -- order relative to the later UPDATE. target_table is selected above from
  -- the two allowed entities, and identity values stay bound.
  if new.operation='update' then
    execute format('select exists(select 1 from public.%I where id=$1 and user_id=$2)',target_table)
      into target_exists using new.record_id,new.user_id;
    if not target_exists then
      new.outcome := 'not_found';
      new.revision := public.read_budget_history_revision();
      return new;
    end if;
  end if;
  -- The legacy schema has single-column FKs. Check owner as well as the ID,
  -- and retain a row lock through the write to exclude concurrent owner changes.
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
    execute format('delete from public.%I where id=$1 and user_id=$2',target_table) using new.record_id,new.user_id;
  else
    -- Only allowlisted column names enter SQL, and JSON values stay bound.
    -- Omitted fields retain database defaults on insert and current values on
    -- conflict/update. JSON null deliberately clears nullable columns.
    select string_agg(format('%I',k),', ' order by k), string_agg(format('p.%I',k),', ' order by k),
      string_agg(format('%1$I = %2$s.%1$I',k,case new.operation when 'create' then 'excluded' else 'p' end),', ' order by k)
      into columns_sql,values_sql,assignments_sql from jsonb_object_keys(payload) keys(k);
    if new.operation='create' then
      -- D5 queues use deterministic row IDs with upsert semantics.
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
    perform 1 from public.budget_transactions where id=new.record_id and user_id=new.user_id;
    if found then new.outcome := 'conflict'; end if;
  end if;
  new.revision := public.read_budget_history_revision();
  return new;
end;
$$;
