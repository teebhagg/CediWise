begin;

select plan(13);

insert into auth.users (id, aud, role, email, encrypted_password)
select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       'authenticated', 'authenticated', 'quiz-attempt-' || n || '@example.invalid', ''
from generate_series(500, 521) n;
insert into public.lessons (id, title, module, difficulty, duration_minutes, version, last_updated)
values ('quiz-attempt-scoreboard-fixture', 'Quiz attempt fixture', 'MOD-01', 'beginner', 5, '1.0.0', now());

insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
select gen_random_uuid(),
       ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       'quiz-attempt-scoreboard-fixture', '1.0.0',
       case when n <= 510 then 0.4 else 0.8 end,
       '2026-11-28 10:00:00+00'::timestamptz
from generate_series(501, 521) n;
insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
select gen_random_uuid(), ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       'quiz-attempt-scoreboard-fixture', 'below-threshold-version', 0.7,
       '2026-11-28 10:00:00+00'::timestamptz
from generate_series(501, 519) n;
insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
select gen_random_uuid(), ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       'quiz-attempt-scoreboard-fixture', 'boundary-version', 0.7,
       '2026-11-28 10:00:00+00'::timestamptz
from generate_series(501, 520) n;
-- An earlier lower score for one peer must not count when that peer's latest score is higher.
insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000501', 'quiz-attempt-scoreboard-fixture', '1.0.0', 0.9, '2026-11-28 11:00:00+00');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000500', true);
select lives_ok(
  $$insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
    values ('00000000-0000-0000-0000-000000000599', '00000000-0000-0000-0000-000000000500', 'quiz-attempt-scoreboard-fixture', '1.0.0', 0.5, '2026-11-28 10:00:00+00')$$,
  'a learner may append their own attempt'
);
select lives_ok(
  $$insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
    values ('00000000-0000-0000-0000-000000000596', '00000000-0000-0000-0000-000000000500', 'quiz-attempt-scoreboard-fixture', 'boundary-version', 0.5, '2026-11-28 10:00:00+00')$$,
  'learner may save attempt for exact-threshold cohort'
);
select lives_ok(
  $$insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
    values ('00000000-0000-0000-0000-000000000597', '00000000-0000-0000-0000-000000000500', 'quiz-attempt-scoreboard-fixture', 'below-threshold-version', 0.5, '2026-11-28 10:00:00+00')$$,
  'learner may save a separate quiz-version attempt'
);
select is(
  (select count(*)::integer from public.user_lesson_quiz_attempts where user_id = '00000000-0000-0000-0000-000000000501'),
  0,
  'RLS hides peer attempt rows'
);
select is(
  (select jsonb_build_object('threshold_met', threshold_met, 'percentile', percentile)
   from public.get_lesson_quiz_percentile('quiz-attempt-scoreboard-fixture', '1.0.0')),
  '{"threshold_met": true, "percentile": 42}'::jsonb,
  'scoreboard excludes self and uses only each peer latest attempt'
);
select is(
  (select jsonb_build_object('threshold_met', threshold_met, 'percentile', percentile)
   from public.get_lesson_quiz_percentile('quiz-attempt-scoreboard-fixture', 'below-threshold-version')),
  '{"threshold_met": false, "percentile": null}'::jsonb,
  'scoreboard suppresses results below the minimum cohort threshold'
);
select is(
  (select jsonb_build_object('threshold_met', threshold_met, 'percentile', percentile)
   from public.get_lesson_quiz_percentile('quiz-attempt-scoreboard-fixture', 'boundary-version')),
  '{"threshold_met": true, "percentile": 0}'::jsonb,
  'scoreboard becomes available at exactly 20 other learners'
);
select throws_ok(
  $$insert into public.user_lesson_quiz_attempts (id, user_id, lesson_id, quiz_version, score, attempted_at)
    values ('00000000-0000-0000-0000-000000000598', '00000000-0000-0000-0000-000000000501', 'quiz-attempt-scoreboard-fixture', '1.0.0', 0.5, now())$$,
  '42501', null, 'cross-account attempt insert is rejected'
);
select throws_ok(
  $$update public.user_lesson_quiz_attempts set score = 1 where id = '00000000-0000-0000-0000-000000000599'$$,
  '42501', null, 'quiz attempts cannot be edited after insertion'
);
select is(
  (select pg_get_function_result('public.get_lesson_quiz_percentile(text,text)'::regprocedure)),
  'TABLE(threshold_met boolean, percentile integer)',
  'scoreboard result exposes no peer IDs, counts, or scores'
);
select ok(
  has_function_privilege('authenticated', 'public.get_lesson_quiz_percentile(text,text)', 'EXECUTE'),
  'authenticated learners can request their own aggregate'
);
select ok(
  not has_function_privilege('anon', 'public.get_lesson_quiz_percentile(text,text)', 'EXECUTE'),
  'anonymous callers cannot probe the aggregate'
);

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000521';
select is(
  (select count(*)::integer from public.user_lesson_quiz_attempts where user_id = '00000000-0000-0000-0000-000000000521'),
  0,
  'account deletion cascades quiz attempt history'
);

select * from finish();
rollback;
