-- PostgREST retries SQLSTATE 40001 without limit. A stale revision never becomes
-- fresh, so one request looped forever and saturated the database CPU.
-- PostgREST's custom error form keeps code 40001 for clients and returns HTTP 409
-- without raising a retryable SQLSTATE inside Postgres.
-- Never raise 40001 or 40P01 from a function the API can call.

CREATE OR REPLACE FUNCTION public.read_budget_history_revision(p_expected_revision bigint DEFAULT NULL::bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  owner_id uuid := auth.uid();
  snapshot_revision bigint;
begin
  if owner_id is null then raise exception 'authentication required' using errcode = '42501'; end if;
  select coalesce((select r.revision from public.budget_history_revisions r where r.user_id = owner_id), 0)
    into snapshot_revision;
  if p_expected_revision is not null and p_expected_revision <> snapshot_revision then
    raise sqlstate 'PGRST' using
      message = '{"code":"40001","message":"budget history revision changed","details":null,"hint":null}',
      detail = '{"status":409,"headers":{}}';
  end if;
  return snapshot_revision;
end;
$function$;

CREATE OR REPLACE FUNCTION public.insert_budget_rollover_deposit(p_expected_revision bigint, p_expected_income_revision bigint, p_id uuid, p_source_cycle_id uuid, p_amount numeric, p_disposable_income numeric, p_note text DEFAULT NULL::text, p_deposited_at timestamp with time zone DEFAULT now(), p_created_at timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
