-- "Real or Scam?" results: one row per finished level. Owners can add and read their own
-- rows; the admin dashboard reads aggregates with the service role.
create table if not exists public.scam_game_runs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  level smallint not null check (level between 1 and 5),
  content_version text not null check (length(content_version) between 1 and 32),
  score smallint not null check (score between 0 and 10),
  -- [{"q":"l1-q1","label":"...","correct":true,"ms":1200}, ...], one per scenario
  answers jsonb not null check (
    jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) = 10 and pg_column_size(answers) < 8192
  ),
  duration_ms integer not null check (duration_ms >= 0),
  completed_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists scam_game_runs_user_level_idx
  on public.scam_game_runs (user_id, level, score desc);
create index if not exists scam_game_runs_completed_idx
  on public.scam_game_runs (completed_at desc);

alter table public.scam_game_runs enable row level security;
create policy scam_game_runs_select_own on public.scam_game_runs
  for select to authenticated using (user_id = (select auth.uid()));
create policy scam_game_runs_insert_own on public.scam_game_runs
  for insert to authenticated with check (user_id = (select auth.uid()));
revoke all on public.scam_game_runs from anon, authenticated;
grant select, insert on public.scam_game_runs to authenticated;
grant select on public.scam_game_runs to service_role;

create or replace function public.get_scam_game_analytics(p_since timestamptz)
returns jsonb
language sql stable
set search_path = ''
as $$
  with runs as (
    select * from public.scam_game_runs r where r.completed_at >= p_since
  )
  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'runs', count(*),
        'players', count(distinct user_id),
        'avg_score', coalesce(round(avg(score), 1), 0),
        'pass_rate', coalesce(round(100.0 * count(*) filter (where score >= 7) / nullif(count(*), 0), 1), 0)
      ) from runs
    ),
    'levels', coalesce((
      select jsonb_agg(l order by l.level) from (
        select level,
               count(*) as runs,
               count(distinct user_id) as players,
               round(avg(score), 1) as avg_score,
               round(100.0 * count(*) filter (where score >= 7) / count(*), 1) as pass_rate,
               round(avg(duration_ms) / 1000.0) as avg_seconds
        from runs group by level
      ) l
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(d order by d.day) from (
        select (completed_at at time zone 'Africa/Accra')::date as day, count(*) as runs
        from runs group by 1
      ) d
    ), '[]'::jsonb),
    'hardest', coalesce((
      select jsonb_agg(q order by q.miss_rate desc, q.answered desc) from (
        select a ->> 'q' as id,
               max(a ->> 'label') as label,
               count(*) as answered,
               round(100.0 * count(*) filter (where a ->> 'correct' = 'false') / count(*), 1) as miss_rate
        from runs, jsonb_array_elements(runs.answers) as a
        group by 1
        order by miss_rate desc, answered desc
        limit 10
      ) q
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.get_scam_game_analytics(timestamptz) from public, anon, authenticated;
grant execute on function public.get_scam_game_analytics(timestamptz) to service_role;

comment on table public.scam_game_runs is
  'Finished Real or Scam levels, retained until account deletion; rows are private to their owner.';
