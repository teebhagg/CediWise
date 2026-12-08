begin;

select plan(7);

insert into auth.users (id, aud, role, email, encrypted_password)
values
  ('00000000-0000-0000-0000-000000000061', 'authenticated', 'authenticated', 'lesson-progress-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000062', 'authenticated', 'authenticated', 'lesson-progress-b@example.invalid', '');
insert into public.lessons (id, title, module, difficulty, duration_minutes, version, last_updated)
values ('lesson-progress-version-fixture', 'Progress version fixture', 'MOD-01', 'beginner', 5, '1.0.0', now());

select has_column('public', 'user_lesson_progress', 'lesson_version', 'lesson version column exists');
select has_column('public', 'user_lesson_progress', 'quiz_score_version', 'quiz version column exists');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000061', true);
select lives_ok(
  $$insert into public.user_lesson_progress (user_id, lesson_id, quiz_score)
    values ('00000000-0000-0000-0000-000000000061', 'lesson-progress-version-fixture', 0.8)$$,
  'legacy rows can be represented with unknown versions'
);
select is(
  (select count(*)::integer from public.user_lesson_progress where lesson_id = 'lesson-progress-version-fixture'),
  1,
  'owner can read own progress'
);
select is(
  (select count(*)::integer from public.user_lesson_progress where user_id = '00000000-0000-0000-0000-000000000062'),
  0,
  'other account progress is hidden by RLS'
);
select throws_ok(
  $$insert into public.user_lesson_progress (user_id, lesson_id) values ('00000000-0000-0000-0000-000000000062', 'cross-account-fixture')$$,
  '42501', null, 'cross-account progress insert is rejected'
);
select is(
  (select lesson_version || ':' || quiz_score_version from public.user_lesson_progress where lesson_id = 'lesson-progress-version-fixture'),
  null,
  'legacy version fields remain nullable'
);

select * from finish();
rollback;
