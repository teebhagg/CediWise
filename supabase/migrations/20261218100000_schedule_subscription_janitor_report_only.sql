begin;

-- Daily subscription janitor, report-only: it counts what is overdue in
-- public.subscription_janitor_runs and changes no subscription.
--
-- Operator setup per environment (the job does nothing until both exist):
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<same value as the CRON_SECRET function secret>', 'cron_secret');
create extension if not exists pg_net;

select cron.schedule(
  'subscription-janitor-report',
  '15 1 * * *',
  $job$
  select net.http_post(
    url := project.decrypted_secret || '/functions/v1/subscription-janitor?mode=report_only',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-internal-service-token', token.decrypted_secret
    ),
    timeout_milliseconds := 30000
  )
  from vault.decrypted_secrets project, vault.decrypted_secrets token
  where project.name = 'project_url' and token.name = 'cron_secret';
  $job$
);

commit;
