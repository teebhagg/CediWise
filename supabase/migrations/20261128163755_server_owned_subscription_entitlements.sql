begin;

-- Subscription plan/status and scheduled changes are server-owned.
drop policy if exists subscriptions_self on public.subscriptions;
drop policy if exists subscriptions_select_own on public.subscriptions;

create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;

comment on policy subscriptions_select_own on public.subscriptions is
  'Users may read their own subscription. Subscription writes are performed by trusted server workflows only.';

commit;
