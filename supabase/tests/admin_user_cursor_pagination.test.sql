BEGIN;
SELECT plan(18);

INSERT INTO auth.users (id, aud, role, email, encrypted_password, created_at)
SELECT
  md5('admin-cursor-fixture-' || n::text)::uuid,
  'authenticated',
  'authenticated',
  'admin-cursor-fixture-' || n::text || '@example.invalid',
  '',
  '2026-01-01T00:00:00Z'::timestamptz
FROM generate_series(1, 1005) AS n;

INSERT INTO auth.users (id, aud, role, email, encrypted_password, created_at)
SELECT
  md5('admin-cursor-null-' || n::text)::uuid,
  'authenticated',
  'authenticated',
  'admin-cursor-null-' || n::text || '@example.invalid',
  '',
  NULL
FROM generate_series(1, 4) AS n;

INSERT INTO public.profiles (id, setup_completed)
VALUES (md5('admin-cursor-fixture-1005')::uuid, true);

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

CREATE TEMP TABLE first_user_page AS
SELECT public.admin_list_users_page(
  50, NULL, NULL, 'next', '{"search":"admin-cursor-fixture"}'::jsonb
) AS result;

CREATE TEMP TABLE second_user_page AS
SELECT public.admin_list_users_page(
  50,
  (result->'nextCursor'->>'createdAt')::timestamptz,
  (result->'nextCursor'->>'id')::uuid,
  'next',
  '{"search":"admin-cursor-fixture"}'::jsonb
) AS result
FROM first_user_page;

CREATE TEMP TABLE previous_user_page AS
SELECT public.admin_list_users_page(
  50,
  (result->'previousCursor'->>'createdAt')::timestamptz,
  (result->'previousCursor'->>'id')::uuid,
  'previous',
  '{"search":"admin-cursor-fixture"}'::jsonb
) AS result
FROM second_user_page;

INSERT INTO auth.users (id, aud, role, email, encrypted_password, created_at)
VALUES (md5('admin-cursor-concurrent')::uuid, 'authenticated', 'authenticated',
  'admin-cursor-fixture-new@example.invalid', '', '2026-01-02T00:00:00Z');

CREATE TEMP TABLE second_page_after_insert AS
SELECT public.admin_list_users_page(
  50,
  (result->'nextCursor'->>'createdAt')::timestamptz,
  (result->'nextCursor'->>'id')::uuid,
  'next',
  '{"search":"admin-cursor-fixture"}'::jsonb
) AS result
FROM first_user_page;

CREATE TEMP TABLE first_null_timestamp_page AS
SELECT public.admin_list_users_page(
  2, NULL, NULL, 'next', '{"search":"admin-cursor-null"}'::jsonb
) AS result;

CREATE TEMP TABLE second_null_timestamp_page AS
SELECT public.admin_list_users_page(
  2,
  (result->'nextCursor'->>'createdAt')::timestamptz,
  (result->'nextCursor'->>'id')::uuid,
  'next',
  '{"search":"admin-cursor-null"}'::jsonb
) AS result
FROM first_null_timestamp_page;

SELECT is(jsonb_array_length(result->'users'), 50, 'first cursor page has the requested bounded size') FROM first_user_page;
SELECT is((result->>'total')::integer, 1005, 'count includes users beyond the Auth API single-page limit') FROM first_user_page;
SELECT is((result->>'hasNext')::boolean, true, 'first page reports another page') FROM first_user_page;
SELECT is((result->>'hasPrevious')::boolean, false, 'first page has no previous cursor') FROM first_user_page;
SELECT is(jsonb_array_length(result->'users'), 50, 'second cursor page has the requested bounded size') FROM second_user_page;
SELECT is((result->>'hasPrevious')::boolean, true, 'second page reports a previous page') FROM second_user_page;
SELECT is((SELECT result->'users' FROM previous_user_page), (SELECT result->'users' FROM first_user_page),
  'previous navigation returns the original first page');
SELECT is((SELECT result->'users' FROM second_page_after_insert), (SELECT result->'users' FROM second_user_page),
  'a newer concurrent insertion does not shift the next cursor page');
SELECT is((SELECT (result->>'total')::integer FROM second_page_after_insert), 1006,
  'a later page reports the updated filtered total');
SELECT is((result->'nextCursor'->>'createdAt')::timestamptz, 'epoch'::timestamptz, 'null Auth timestamps receive a stable epoch cursor') FROM first_null_timestamp_page;
SELECT is(jsonb_array_length(result->'users'), 2, 'cursor pagination advances through null Auth timestamps') FROM second_null_timestamp_page;
SELECT ok(NOT EXISTS (
  SELECT 1
  FROM jsonb_array_elements((SELECT result->'users' FROM first_null_timestamp_page)) AS a(user_row)
  JOIN jsonb_array_elements((SELECT result->'users' FROM second_null_timestamp_page)) AS b(user_row)
    ON a.user_row->>'id' = b.user_row->>'id'
), 'null-timestamp cursor pages do not duplicate users');
SELECT ok(NOT EXISTS (
  SELECT 1
  FROM jsonb_array_elements((SELECT result->'users' FROM first_user_page)) AS a(user_row)
  JOIN jsonb_array_elements((SELECT result->'users' FROM second_user_page)) AS b(user_row)
    ON a.user_row->>'id' = b.user_row->>'id'
), 'cursor pages do not duplicate users when created_at values tie');
SELECT ok(
  ((SELECT result->'users'->49->>'id' FROM first_user_page) >
   (SELECT result->'users'->0->>'id' FROM second_user_page)),
  'UUID tie-breaker keeps keyset pages in descending order'
);
SELECT is(
  (public.admin_list_users_page(50, NULL, NULL, 'next', '{"search":"admin-cursor-fixture","profileStatus":"complete"}'::jsonb)->>'total')::integer,
  1,
  'profile filters are applied before pagination and counting'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.admin_list_users_page(integer,timestamptz,uuid,text,jsonb)', 'EXECUTE'),
  'anon cannot execute the Auth directory query'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.admin_list_users_page(integer,timestamptz,uuid,text,jsonb)', 'EXECUTE'),
  'authenticated users cannot execute the Auth directory query'
);
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok(
  $$SELECT public.admin_list_users_page(20, NULL, NULL, 'next', '{}'::jsonb)$$,
  '42501', NULL, 'function rejects callers without the service-role claim'
);

SELECT * FROM finish();
ROLLBACK;
