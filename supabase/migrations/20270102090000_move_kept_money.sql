-- Money kept for slow months, moved to Savings once pay is the same each month again.
-- It becomes the Savings entry of the month it came from, and a month can only have one
-- (vault_deposits_user_cycle_unique), so two phones cannot add the same money twice.
begin;

create function public.move_kept_money(p_source_cycle_id uuid, p_amount numeric)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  source_cycle public.budget_cycles%rowtype;
  next_mode text;
  kept numeric;
  deposit public.vault_deposits%rowtype;
begin
  if owner_id is null then raise exception 'authentication required' using errcode = '42501'; end if;

  -- Locked before looking, so a second phone waits here and then finds the first one's entry.
  select c.* into source_cycle from public.budget_cycles c
    where c.id = p_source_cycle_id and c.user_id = owner_id for update;
  if not found then raise exception 'unknown budget month' using errcode = '22023'; end if;

  select d.* into deposit from public.vault_deposits d
    where d.user_id = owner_id and d.source = 'cycle_rollover' and d.source_cycle_id = source_cycle.id;
  if found then return pg_catalog.to_jsonb(deposit); end if;

  -- While the next month also has varying pay, the money is still needed there.
  select c.income_mode into next_mode from public.budget_cycles c
    where c.user_id = owner_id and c.start_date > source_cycle.start_date
    order by c.start_date limit 1;
  if source_cycle.income_mode <> 'variable' or next_mode is distinct from 'fixed' then
    raise exception 'this month has no kept money to move' using errcode = '22023';
  end if;

  select (m->>'carried_out')::numeric into kept
    from pg_catalog.jsonb_array_elements(budget_history_private.variable_income_state(owner_id)->'months') m
    where (m->>'cycle_id')::uuid = source_cycle.id;
  -- Only ever move the amount the person was shown.
  if kept is null or kept <= 0 or p_amount is null or pg_catalog.round(p_amount, 2) <> kept then
    raise exception 'the kept amount has changed' using errcode = '22023';
  end if;

  deposit.id := gen_random_uuid();
  insert into budget_history_private.rollover_write_authorizations(backend_pid, transaction_id, deposit_id, user_id)
  values (pg_catalog.pg_backend_pid(), pg_catalog.txid_current(), deposit.id, owner_id);
  insert into public.vault_deposits(id, user_id, source, amount, source_cycle_id, note, deposited_at)
  values (deposit.id, owner_id, 'cycle_rollover', kept, source_cycle.id, 'Kept for slow months',
    least(pg_catalog.now(), (source_cycle.end_date + 1)::timestamp at time zone 'Africa/Accra'))
  returning * into deposit;
  return pg_catalog.to_jsonb(deposit);
end;
$$;
revoke all on function public.move_kept_money(uuid, numeric) from public, anon, service_role;
grant execute on function public.move_kept_money(uuid, numeric) to authenticated;
comment on function public.move_kept_money(uuid, numeric) is
  'Moves what was left of the last varying-pay month to Savings, once per month whatever the number of phones.';

commit;
