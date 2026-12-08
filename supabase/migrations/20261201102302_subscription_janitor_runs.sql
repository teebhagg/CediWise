create table public.subscription_janitor_runs (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('report_only', 'apply')),
  status text not null check (status in ('running', 'succeeded', 'incomplete', 'failed', 'skipped')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  cadence_candidate_count integer not null default 0 check (cadence_candidate_count >= 0),
  momo_grace_candidate_count integer not null default 0 check (momo_grace_candidate_count >= 0),
  grace_expiry_candidate_count integer not null default 0 check (grace_expiry_candidate_count >= 0),
  cadence_updated_count integer not null default 0 check (cadence_updated_count >= 0),
  momo_grace_started_count integer not null default 0 check (momo_grace_started_count >= 0),
  grace_expired_count integer not null default 0 check (grace_expired_count >= 0),
  cadence_failure_count integer not null default 0 check (cadence_failure_count >= 0),
  momo_grace_failure_count integer not null default 0 check (momo_grace_failure_count >= 0),
  grace_expiry_failure_count integer not null default 0 check (grace_expiry_failure_count >= 0),
  results_truncated boolean not null default false
);

alter table public.subscription_janitor_runs enable row level security;

revoke all on table public.subscription_janitor_runs from public, anon, authenticated;
grant select, insert, update on table public.subscription_janitor_runs to service_role;

create policy subscription_janitor_runs_service_role
  on public.subscription_janitor_runs
  for all
  to service_role
  using (true)
  with check (true);

create index subscription_janitor_runs_started_at_idx
  on public.subscription_janitor_runs (started_at desc);

create index subscription_janitor_runs_success_finished_at_idx
  on public.subscription_janitor_runs (finished_at desc)
  where status = 'succeeded';
