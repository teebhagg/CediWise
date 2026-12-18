begin;

-- Hotfix: users could write their own plan, and anyone could read or change the billing log.
drop policy if exists subscriptions_self on public.subscriptions;
drop policy if exists subscriptions_select_own on public.subscriptions;
drop policy if exists subscriptions_insert_own_trial on public.subscriptions;

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;

create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

-- shortcut: app versions up to 0.4.0 on main upsert their own trial row. The UPDATE column grant is only
-- there because Postgres requires it for ON CONFLICT; with no UPDATE policy no row can be changed.
-- 20261128163755 removes this path once those versions are retired.
grant insert (user_id, plan, status, trial_ends_at, updated_at),
      update (user_id, plan, status, trial_ends_at, updated_at)
  on public.subscriptions to authenticated;

create policy subscriptions_insert_own_trial on public.subscriptions
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and plan = 'sme'
    and status = 'trial'
    and trial_ends_at is not null
    and trial_ends_at <= now() + interval '31 days'
  );

drop policy if exists service_role_sub_log on public.subscription_activity_log;
revoke all on public.subscription_activity_log from anon, authenticated;

commit;
