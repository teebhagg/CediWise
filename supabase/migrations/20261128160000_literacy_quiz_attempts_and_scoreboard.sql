create table if not exists public.user_lesson_quiz_attempts (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id text not null references public.lessons(id) on delete cascade,
  quiz_version text not null,
  score numeric not null check (score >= 0 and score <= 1),
  attempted_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists user_lesson_quiz_attempts_user_lesson_version_idx
  on public.user_lesson_quiz_attempts (user_id, lesson_id, quiz_version, attempted_at desc);
create index if not exists user_lesson_quiz_attempts_peer_latest_idx
  on public.user_lesson_quiz_attempts (lesson_id, quiz_version, user_id, attempted_at desc);

alter table public.user_lesson_quiz_attempts enable row level security;
create policy user_lesson_quiz_attempts_select_own on public.user_lesson_quiz_attempts
  for select to authenticated using (user_id = auth.uid());
create policy user_lesson_quiz_attempts_insert_own on public.user_lesson_quiz_attempts
  for insert to authenticated with check (user_id = auth.uid());
grant select, insert on public.user_lesson_quiz_attempts to authenticated;
revoke update, delete on public.user_lesson_quiz_attempts from authenticated;
revoke all on public.user_lesson_quiz_attempts from anon;

create or replace function public.get_lesson_quiz_percentile(p_lesson_id text, p_quiz_version text)
returns table (threshold_met boolean, percentile integer)
language sql stable security definer
set search_path = ''
as $$
  with me as (
    select a.score from public.user_lesson_quiz_attempts a
    where a.user_id = auth.uid() and a.lesson_id = p_lesson_id and a.quiz_version = p_quiz_version
    order by a.attempted_at desc, a.created_at desc limit 1
  ), peer_latest as (
    select distinct on (a.user_id) a.user_id, a.score
    from public.user_lesson_quiz_attempts a
    where a.lesson_id = p_lesson_id and a.quiz_version = p_quiz_version and a.user_id <> auth.uid()
    order by a.user_id, a.attempted_at desc, a.created_at desc
  ), cohort as (
    select count(*)::integer as n, count(*) filter (where p.score < (select score from me))::integer as below
    from peer_latest p
  )
  select (c.n >= 20 and exists(select 1 from me)) as threshold_met,
         case when c.n >= 20 and exists(select 1 from me) then floor(100.0 * c.below / c.n)::integer else null end as percentile
  from cohort c
  where auth.uid() is not null;
$$;
revoke all on function public.get_lesson_quiz_percentile(text, text) from public, anon;
grant execute on function public.get_lesson_quiz_percentile(text, text) to authenticated;

comment on table public.user_lesson_quiz_attempts is
  'Versioned quiz history, retained until account deletion; rows are private to their owner.';
comment on function public.get_lesson_quiz_percentile(text, text) is
  'Returns only whether at least 20 other learners exist and the caller percentile; no peer count, IDs, or scores are exposed.';
