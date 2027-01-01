-- Delete a user's budget data in one transaction. The client used to run one
-- DELETE per table, which failed forever on debt_payments (no client DELETE
-- grant, ON DELETE RESTRICT) and could leave the account half reset.
create table if not exists budget_history_private.reset_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  intent_uuid uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, intent_uuid)
);
alter table budget_history_private.reset_receipts enable row level security;
revoke all on budget_history_private.reset_receipts from public, anon, authenticated;

-- p_intent_uuid makes a retry after a lost response a no-op.
-- p_before is for resets queued by older app versions: only rows that existed
-- when the reset was requested are removed.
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

revoke all on function public.reset_budget(uuid, uuid, boolean, timestamptz) from public, anon;
grant execute on function public.reset_budget(uuid, uuid, boolean, timestamptz) to authenticated;
