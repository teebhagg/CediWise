# Switching the automations on

**Last reviewed:** 2027-01-01. All three jobs passed on local Supabase with the app closed. Nothing here has been run on the hosted project. Follow [the preflight](OPERATOR_PREFLIGHT.md) first.

Order matters: an app without the migration shows no undo, and a function without its setting refuses the schedule.

1. Apply the pending migrations, including `20261231150000_automatic_rollover_undo.sql`.
2. Deploy `generate-reminders`, `ai-budget-nudge` and `ai-analyze-cycle` with the repository's `config.toml`.
3. Check that `CRON_SECRET` is set for the functions, that the same value is in Vault as `cron_secret`, and that `EXPO_ACCESS_TOKEN` is set. `ai-budget-nudge` returns 503 without it. On 2027-01-01 production had `CRON_SECRET` but not `EXPO_ACCESS_TOKEN`: create one in the Expo account and add it as a function secret. Leave `EXPO_PUSH_URL` unset; it is for local tests only.
4. Release the app.
5. Run each job once by hand and read the reply. Then add the schedules one at a time, a few days apart.

Ghana is on UTC all year, so these times are local. Replace `PROJECT_REF`.

```sql
-- New cycles for people who chose automation, even if they do not open the app.
select cron.schedule('budget-rollover-due', '*/30 * * * *',
  $job$call budget_jobs.run_due_rollovers_proc();$job$);

-- Two reminder lines for the coming week.
select cron.schedule('generate-reminders', '0 0 * * 0', $job$
  select net.http_post(
    url := 'https://PROJECT_REF.supabase.co/functions/v1/generate-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-service-token',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)),
    timeout_milliseconds := 60000);
$job$);

-- A budget warning, at most once in 72 hours for each person.
select cron.schedule('ai-budget-nudge', '0 17 * * *', $job$
  select net.http_post(
    url := 'https://PROJECT_REF.supabase.co/functions/v1/ai-budget-nudge',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-service-token',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)),
    timeout_milliseconds := 60000);
$job$);
```

The replies are in `net._http_response`, and `cron.job_run_details` shows each run. The rollover job skips accounts that have never saved a budget automation choice.

To stop one: `select cron.unschedule('ai-budget-nudge');`

Keep `daily-cash-flow-check` off. Its forecast is not reliable enough to warn people with. `ai-analyze-cycle` needs no schedule: the app asks for it when a cycle ends.
