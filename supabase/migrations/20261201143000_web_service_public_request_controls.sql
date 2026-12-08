begin;

alter table public.feedback
  add column if not exists client_submission_id uuid;
do $migration$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'feedback_client_submission_source_check'
      and conrelid = 'public.feedback'::regclass
  ) then
    alter table public.feedback
      add constraint feedback_client_submission_source_check
      check (client_submission_id is null or source = 'website_feedback_page');
  end if;
end;
$migration$;
create unique index if not exists feedback_client_submission_id_uidx
  on public.feedback (client_submission_id);

alter table public.website_reports
  add column if not exists client_submission_id uuid;
create unique index if not exists website_reports_client_submission_id_uidx
  on public.website_reports (client_submission_id);

create table public.web_service_rate_limits (
  route text not null check (route in ('report', 'feedback', 'newsletter', 'beta')),
  subject_hash text not null check (subject_hash = 'global' or subject_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  expires_at timestamptz not null,
  primary key (route, subject_hash, window_started_at)
);
create index web_service_rate_limits_expires_at_idx
  on public.web_service_rate_limits (expires_at);
alter table public.web_service_rate_limits enable row level security;
revoke all on table public.web_service_rate_limits from public, anon, authenticated;
grant all on table public.web_service_rate_limits to service_role;

create or replace function public.consume_web_service_rate_limit(
  p_route text,
  p_subject_hash text
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_retry integer;
  v_global_count integer := 0;
  v_subject_count integer := 0;
  v_window_seconds integer;
  v_subject_limit integer := 3;
  v_global_limit integer;
  v_bucket_number bigint;
  v_window_started_at timestamptz;
begin
  if p_subject_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid rate limit request' using errcode = '22023';
  end if;

  case p_route
    when 'report' then
      v_window_seconds := 600;
      v_global_limit := 50;
    when 'feedback' then
      v_window_seconds := 600;
      v_global_limit := 50;
    when 'newsletter' then
      v_window_seconds := 3600;
      v_global_limit := 25;
    when 'beta' then
      v_window_seconds := 86400;
      v_global_limit := 25;
    else
      raise exception 'invalid rate limit route' using errcode = '22023';
  end case;

  v_bucket_number := floor(extract(epoch from v_now) / v_window_seconds)::bigint;
  v_window_started_at := pg_catalog.to_timestamp(v_bucket_number * v_window_seconds);

  delete from public.web_service_rate_limits where expires_at <= v_now;
  v_retry := greatest(1, ceil(extract(epoch from
    (v_window_started_at + (v_window_seconds * interval '1 second') - v_now)))::integer);

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_route),
    pg_catalog.hashtext(v_bucket_number::text)
  );
  select request_count into v_global_count from public.web_service_rate_limits
    where route = p_route and subject_hash = 'global' and window_started_at = v_window_started_at;
  select request_count into v_subject_count from public.web_service_rate_limits
    where route = p_route and subject_hash = p_subject_hash and window_started_at = v_window_started_at;
  if coalesce(v_global_count, 0) >= v_global_limit
    or coalesce(v_subject_count, 0) >= v_subject_limit then
    return query select false, v_retry;
    return;
  end if;

  insert into public.web_service_rate_limits
    (route, subject_hash, window_started_at, request_count, expires_at)
  values (p_route, p_subject_hash, v_window_started_at, 1,
    v_window_started_at + (v_window_seconds * interval '1 second') + interval '1 day')
  on conflict (route, subject_hash, window_started_at) do update
    set request_count = public.web_service_rate_limits.request_count + 1;
  insert into public.web_service_rate_limits
    (route, subject_hash, window_started_at, request_count, expires_at)
  values (p_route, 'global', v_window_started_at, 1,
    v_window_started_at + (v_window_seconds * interval '1 second') + interval '1 day')
  on conflict (route, subject_hash, window_started_at) do update
    set request_count = public.web_service_rate_limits.request_count + 1;

  return query select true, 0;
end;
$function$;

revoke all on function public.consume_web_service_rate_limit(text, text)
  from public, anon, authenticated;
grant execute on function public.consume_web_service_rate_limit(text, text)
  to service_role;

do $schedule$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname = 'web-service-rate-limit-cleanup';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule(
    'web-service-rate-limit-cleanup',
    '*/15 * * * *',
    'delete from public.web_service_rate_limits where expires_at <= now();'
  );
end;
$schedule$;

commit;
