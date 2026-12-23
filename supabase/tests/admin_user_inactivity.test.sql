BEGIN;
SELECT plan(6);

INSERT INTO auth.users (id, aud, role, email, encrypted_password, created_at, last_sign_in_at)
VALUES
  (md5('admin-activity-recent-signin')::uuid, 'authenticated', 'authenticated', 'admin-activity-test-recent-signin@example.invalid', '', now(), now() - interval '1 day'),
  (md5('admin-activity-recent-device')::uuid, 'authenticated', 'authenticated', 'admin-activity-test-recent-device@example.invalid', '', now(), now() - interval '90 days'),
  (md5('admin-activity-old')::uuid, 'authenticated', 'authenticated', 'admin-activity-test-old@example.invalid', '', now(), now() - interval '90 days'),
  (md5('admin-activity-none')::uuid, 'authenticated', 'authenticated', 'admin-activity-test-none@example.invalid', '', now(), NULL),
  (md5('admin-activity-signin-only')::uuid, 'authenticated', 'authenticated', 'admin-activity-test-signin-only@example.invalid', '', now(), now() - interval '90 days'),
  (md5('admin-activity-device-only')::uuid, 'authenticated', 'authenticated', 'admin-activity-test-device-only@example.invalid', '', now(), NULL);

INSERT INTO public.push_devices (user_id, expo_push_token, platform, last_seen_at)
VALUES
  (md5('admin-activity-recent-signin')::uuid, 'admin-activity-token-1', 'ios', now() - interval '90 days'),
  (md5('admin-activity-recent-device')::uuid, 'admin-activity-token-2', 'ios', now() - interval '1 day'),
  (md5('admin-activity-old')::uuid, 'admin-activity-token-3', 'ios', now() - interval '60 days'),
  (md5('admin-activity-device-only')::uuid, 'admin-activity-token-4', 'ios', now() - interval '1 day');

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

CREATE TEMP TABLE inactivity_page AS
SELECT public.admin_list_users_page(20, NULL, NULL, 'next',
  '{"search":"admin-activity-test","inactiveDays":30}'::jsonb) AS result;

CREATE TEMP TABLE activity_page AS
SELECT public.admin_list_users_page(20, NULL, NULL, 'next',
  '{"search":"admin-activity-test"}'::jsonb) AS result;

SELECT is((SELECT (result->>'total')::integer FROM inactivity_page), 3,
  'only the old and never-active users match the inactivity filter');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM jsonb_array_elements((SELECT result->'users' FROM inactivity_page)) AS row
  WHERE row->>'id' = md5('admin-activity-recent-signin')::uuid::text
), 'a recent sign-in overrides an older device timestamp');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM jsonb_array_elements((SELECT result->'users' FROM inactivity_page)) AS row
  WHERE row->>'id' = md5('admin-activity-recent-device')::uuid::text
), 'a recent device timestamp overrides an older sign-in');
SELECT is((
  SELECT (row->>'lastActiveAt')::timestamptz
  FROM jsonb_array_elements((SELECT result->'users' FROM activity_page)) AS row
  WHERE row->>'id' = md5('admin-activity-recent-signin')::uuid::text
), now() - interval '1 day', 'displayed last activity uses the later timestamp');
SELECT ok(EXISTS (
  SELECT 1 FROM jsonb_array_elements((SELECT result->'users' FROM inactivity_page)) AS row
  WHERE row->>'id' = md5('admin-activity-signin-only')::uuid::text
), 'an old sign-in with no device remains inactive');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM jsonb_array_elements((SELECT result->'users' FROM inactivity_page)) AS row
  WHERE row->>'id' = md5('admin-activity-device-only')::uuid::text
), 'a recent device with no sign-in remains active');

SELECT * FROM finish();
ROLLBACK;
