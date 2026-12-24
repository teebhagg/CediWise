BEGIN;
SELECT plan(14);

SELECT ok(NOT has_function_privilege('anon', 'public.admin_dashboard_user_stats()', 'EXECUTE'), 'anon cannot read stats');
SELECT ok(NOT has_function_privilege('authenticated', 'public.admin_dashboard_user_stats()', 'EXECUTE'), 'authenticated cannot read stats');
SELECT ok(NOT has_function_privilege('authenticated', 'public.admin_dashboard_recent_users(integer)', 'EXECUTE'), 'authenticated cannot read recent users');

SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT throws_ok('SELECT private.admin_dashboard_user_stats()', '42501', NULL, 'stats require the service role claim');
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

CREATE TEMP TABLE before_stats AS SELECT public.admin_dashboard_user_stats() AS s;

-- Ages: 1 day, 10 days, 40 days, 400 days.
INSERT INTO auth.users (id, aud, role, email, encrypted_password, created_at, raw_user_meta_data)
VALUES
  (md5('stats-a')::uuid, 'authenticated', 'authenticated', 'stats-a@example.invalid', '', now() - interval '1 day', '{"full_name":"Stats A"}'),
  (md5('stats-b')::uuid, 'authenticated', 'authenticated', 'stats-b@example.invalid', '', now() - interval '10 days', '{}'),
  (md5('stats-c')::uuid, 'authenticated', 'authenticated', 'stats-c@example.invalid', '', now() - interval '40 days', '{}'),
  (md5('stats-d')::uuid, 'authenticated', 'authenticated', 'stats-d@example.invalid', '', now() - interval '400 days', '{}');

DELETE FROM public.profiles WHERE id IN (md5('stats-a')::uuid, md5('stats-b')::uuid, md5('stats-c')::uuid, md5('stats-d')::uuid);
INSERT INTO public.profiles (id, setup_completed)
VALUES (md5('stats-a')::uuid, true), (md5('stats-b')::uuid, false);

CREATE TEMP TABLE after_stats AS SELECT public.admin_dashboard_user_stats() AS s;

CREATE FUNCTION pg_temp.delta(k text) RETURNS integer LANGUAGE sql AS
  $$ SELECT ((SELECT s->>k FROM after_stats))::integer - ((SELECT s->>k FROM before_stats))::integer $$;

SELECT is(pg_temp.delta('totalUsers'), 4, 'counts every user');
SELECT is(pg_temp.delta('usersWithProfiles'), 2, 'counts profiles');
SELECT is(pg_temp.delta('setupCompletedCount'), 1, 'counts completed setups');
SELECT is(pg_temp.delta('newUsersThisWeek'), 1, 'last 7 days');
SELECT is(pg_temp.delta('newUsersPreviousWeek'), 1, 'prior 7 days');
SELECT is(pg_temp.delta('newUsersThisMonth'), 2, 'last 30 days');
SELECT is(pg_temp.delta('newUsersPreviousMonth'), 1, 'prior 30 days');

SELECT is(
  coalesce((SELECT (s->'signupsByDay'->>to_char((now() - interval '10 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD'))::integer FROM after_stats), 0)
  - coalesce((SELECT (s->'signupsByDay'->>to_char((now() - interval '10 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD'))::integer FROM before_stats), 0),
  1, 'groups signups by UTC day');

SELECT ok(
  NOT (SELECT s->'signupsByDay' ? to_char((now() - interval '400 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD') FROM after_stats),
  'daily series stops after a year');

UPDATE auth.users SET created_at = now() + interval '1 day' WHERE id = md5('stats-a')::uuid;
SELECT is(
  (public.admin_dashboard_recent_users(1)->0) - 'createdAt',
  jsonb_build_object('id', md5('stats-a')::uuid, 'email', 'stats-a@example.invalid', 'phone', NULL,
    'name', 'Stats A', 'hasProfile', true, 'setupCompleted', true),
  'returns the newest user with profile state');

SELECT * FROM finish();
ROLLBACK;
