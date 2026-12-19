begin;
select plan(7);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2');

create temporary table ten as
  select jsonb_agg(jsonb_build_object('q', 'l1-q' || n, 'label', 'Q' || n, 'correct', n > 3, 'ms', 100)) as answers
  from generate_series(1, 10) n;
grant select on ten to authenticated;

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select lives_ok($$
  insert into public.scam_game_runs (id, user_id, level, content_version, score, answers, duration_ms, completed_at)
  select gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 1, 'v1', 7, answers, 1000, now() from ten
$$, 'a player saves their own run');
select throws_ok($$
  insert into public.scam_game_runs (id, user_id, level, content_version, score, answers, duration_ms, completed_at)
  select gen_random_uuid(), '00000000-0000-0000-0000-0000000000b2', 1, 'v1', 7, answers, 1000, now() from ten
$$, '42501', null, 'nobody saves a run for someone else');
select throws_ok($$ update public.scam_game_runs set score = 10 $$, '42501', null, 'runs cannot be edited');
select throws_ok($$ select public.get_scam_game_analytics(now() - interval '1 day') $$, '42501', null,
  'players cannot read analytics');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.scam_game_runs), 0, 'another player sees none of it');

set local role service_role;
select is((public.get_scam_game_analytics(now() - interval '1 day') #>> '{totals,runs}')::int, 1, 'admin totals count the run');
select is((public.get_scam_game_analytics(now() - interval '1 day') #>> '{hardest,0,miss_rate}')::numeric, 100.0,
  'the most missed scenarios come first');

select * from finish();
rollback;
