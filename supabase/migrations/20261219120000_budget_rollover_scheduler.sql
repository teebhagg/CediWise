begin;

-- Server-side budget cycle rollover, prepared but PAUSED: this migration does not
-- create a cron schedule. Enable it only after every existing user's budget mode
-- has been synced (see the note at the bottom).
--
-- The runner calls the existing per-user RPC public.advance_due_budget_cycles for
-- profiles whose budget_engine_mode is EXPLICITLY 'auto_apply_safe_rules'. A null
-- mode is not treated as opted in: users who switched automation off on a device
-- that has not synced yet must not have money moved to Savings.
--
-- Each user is handled in its own transaction (procedure COMMIT per user), so one
-- run does not hold the budget cycle lock across every user.
--
-- No API role can call the runner.

create extension if not exists pg_cron;

create schema if not exists budget_jobs;

-- Remove the earlier single-transaction runner and any schedule it created.
do $$
begin
  perform cron.unschedule('budget-rollover-due');
exception when others then
  null;
end;
$$;

drop function if exists budget_jobs.run_due_rollovers();

-- Runs the rollover RPC as one user. The RPC reads the caller from auth.uid(),
-- so the job sets the JWT subject for this transaction only, then clears it.
create or replace function budget_jobs.run_rollover_for_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.set_config('request.jwt.claim.sub', p_user_id::text, true);
  perform pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.json_build_object('sub', p_user_id::text, 'role', 'authenticated')::text,
    true
  );
  perform public.advance_due_budget_cycles(p_user_id);
  perform pg_catalog.set_config('request.jwt.claim.sub', '', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;

-- Walks the explicitly opted-in profiles and commits after each user. A failure
-- for one user is logged and the loop continues. Must be run with CALL at the top
-- level (pg_cron does this), not inside an explicit transaction block.
-- Deliberately SECURITY INVOKER with no SET clause: PostgreSQL rejects COMMIT in a
-- procedure that is SECURITY DEFINER or has a SET clause. The privileged work stays
-- in budget_jobs.run_rollover_for_user, which is SECURITY DEFINER.
create or replace procedure budget_jobs.run_due_rollovers_proc()
language plpgsql
security invoker
as $$
declare
  target_ids uuid[];
  target_id uuid;
begin
  select coalesce(array_agg(p.id order by p.id), '{}'::uuid[])
    into target_ids
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.budget_engine_mode = 'auto_apply_safe_rules';

  foreach target_id in array target_ids loop
    begin
      perform budget_jobs.run_rollover_for_user(target_id);
    exception when others then
      raise warning 'budget rollover failed for user %: %', target_id, sqlerrm;
    end;
    commit;
  end loop;
end;
$$;

revoke all on function budget_jobs.run_rollover_for_user(uuid) from public, anon, authenticated;
revoke all on procedure budget_jobs.run_due_rollovers_proc() from public, anon, authenticated;

-- Not scheduled here. To enable later, after backfilling budget_engine_mode for
-- existing users, run once in the target environment:
--   select cron.schedule('budget-rollover-due', '*/30 * * * *',
--     $job$call budget_jobs.run_due_rollovers_proc();$job$);

commit;
