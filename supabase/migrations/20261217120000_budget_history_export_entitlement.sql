-- CSV export of budget history is a paid feature. Reading history stays
-- available to every owner (read_budget_history_page is unchanged).
-- This adds a paid-only page reader for the export path, so the entitlement
-- is enforced by the database and not only by the app.
--
-- Entitlement mirrors utils/tierGate.ts getTierInfo:
--   * an unexpired trial counts as paid (SME access), whatever the plan;
--   * otherwise plan must be budget or sme, and status must be null, active,
--     or grace_period with grace_period_end in the future.

create function budget_history_private.has_expense_export_entitlement()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.subscriptions s
    where s.user_id = auth.uid()
      and (
        (s.trial_ends_at is not null and s.trial_ends_at > now())
        or (
          s.plan in ('budget', 'sme')
          and (
            s.status is null
            or s.status = 'active'
            or (s.status = 'grace_period' and s.grace_period_end > now())
          )
        )
      )
  );
$$;

revoke all on function budget_history_private.has_expense_export_entitlement() from public, anon, authenticated, service_role;
grant execute on function budget_history_private.has_expense_export_entitlement() to authenticated;

create function public.read_budget_history_export_page(
  p_expected_revision bigint default null, p_cursor_occurred_at timestamptz default null,
  p_cursor_id uuid default null, p_page_size integer default 100, p_search text default null,
  p_bucket text default null, p_cycle_id uuid default null, p_window_start timestamptz default null,
  p_window_end timestamptz default null, p_month_start date default null, p_month_end date default null,
  p_time_zone text default 'UTC'
) returns table (revision bigint, rows jsonb, next_cursor jsonb, has_more boolean)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not budget_history_private.has_expense_export_entitlement() then
    raise exception using errcode = 'P0001', message = 'expense_export_not_available';
  end if;

  return query
    select * from public.read_budget_history_page(
      p_expected_revision, p_cursor_occurred_at, p_cursor_id, p_page_size, p_search,
      p_bucket, p_cycle_id, p_window_start, p_window_end, p_month_start, p_month_end, p_time_zone
    );
end;
$$;

revoke all on function public.read_budget_history_export_page(bigint, timestamptz, uuid, integer, text, text, uuid, timestamptz, timestamptz, date, date, text)
  from public, anon, service_role;
grant execute on function public.read_budget_history_export_page(bigint, timestamptz, uuid, integer, text, text, uuid, timestamptz, timestamptz, date, date, text)
  to authenticated;
