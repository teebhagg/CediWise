-- Run the overlap guard as the caller and enforce owner scope only for
-- authenticated clients. Privileged local fixtures and service operations
-- retain their established setup paths; anon remains protected by RLS.
create or replace function budget_history_private.prevent_overlapping_budget_cycle_insert()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' and new.user_id is distinct from auth.uid() then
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
