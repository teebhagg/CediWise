-- Close the five tables that are exposed through the public Data API.
-- Campaigns/recipients are only accessed with the server-side service role.
-- App-version checks remain public, read-only, and limited to the active row.
begin;

alter table public.app_versions enable row level security;
alter table public.email_campaigns enable row level security;
alter table public.email_recipients enable row level security;
alter table public.sms_campaigns enable row level security;
alter table public.sms_recipients enable row level security;

revoke all on table
  public.app_versions,
  public.email_campaigns,
  public.email_recipients,
  public.sms_campaigns,
  public.sms_recipients
from public, anon, authenticated;

grant select on table public.app_versions to anon, authenticated;
grant all on table
  public.app_versions,
  public.email_campaigns,
  public.email_recipients,
  public.sms_campaigns,
  public.sms_recipients
to service_role;

-- Remove any previously-created client policies that would become active when
-- RLS is enabled. service_role bypasses RLS and continues to serve the dashboard.
do $$
declare
  v_policy record;
begin
  for v_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'app_versions',
        'email_campaigns',
        'email_recipients',
        'sms_campaigns',
        'sms_recipients'
      ])
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      v_policy.policyname,
      v_policy.schemaname,
      v_policy.tablename
    );
  end loop;
end;
$$;

drop policy if exists app_versions_public_active_select on public.app_versions;
create policy app_versions_public_active_select
  on public.app_versions
  for select
  to anon, authenticated
  using (is_active is true);

-- No client policies are created for campaign or recipient tables. RLS therefore
-- denies Data API access to anon/authenticated while service_role bypasses RLS.

-- SECURITY DEFINER functions are callable through PostgREST only when EXECUTE is
-- granted. Remove the default PUBLIC grant and any direct client-role grants.
-- The guarded self-service routines remain available to signed-in users; all
-- maintenance, trigger, and administrative routines stay server-side.
do $$
declare
  v_signature text;
  v_user_functions text[] := array[
    'public.disable_sms_webhook()',
    'public.get_user_count()',
    'public.rotate_sms_webhook_key()'
  ];
  v_server_functions text[] := array[
    'public.cleanup_old_analytics()',
    'public.get_user_learning_summary(uuid)',
    'public.log_subscription_change()',
    'public.purge_expired_sms_import_logs()',
    'public.sync_profile_from_subscription()',
    'public.sync_subscription_to_profile()'
  ];
begin
  foreach v_signature in array (v_user_functions || v_server_functions) loop
    if to_regprocedure(v_signature) is not null then
      execute format(
        'revoke all on function %s from public, anon, authenticated',
        v_signature
      );
      if v_signature = any(v_user_functions) then
        execute format('grant execute on function %s to authenticated', v_signature);
      else
        execute format('grant execute on function %s to service_role', v_signature);
      end if;
    end if;
  end loop;
end;
$$;

commit;
