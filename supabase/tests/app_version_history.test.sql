BEGIN;
SELECT plan(8);

INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000009701', 'authenticated', 'authenticated', 'ver-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009702', 'authenticated', 'authenticated', 'ver-b@example.invalid', '');
CREATE TEMP VIEW history AS SELECT user_id, platform || ' ' || from_version || ' > ' || to_version AS change
  FROM public.app_version_changes WHERE user_id::text LIKE '%-00000000970_';

-- The same upsert the app sends.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000009701","role":"authenticated"}', true);
INSERT INTO public.push_devices (user_id, expo_push_token, platform, app_version)
  VALUES ('00000000-0000-0000-0000-000000009701', 'ExponentPushToken[ver]', 'ios', '0.3.2');
INSERT INTO public.push_devices (user_id, expo_push_token, platform, app_version)
  VALUES ('00000000-0000-0000-0000-000000009701', 'ExponentPushToken[ver]', 'ios', '0.3.2')
  ON CONFLICT (expo_push_token) DO UPDATE SET app_version = excluded.app_version, last_seen_at = now();
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM history), 0, 'registering and checking in on the same version records nothing');

SET LOCAL ROLE authenticated;
SELECT lives_ok($$INSERT INTO public.push_devices (user_id, expo_push_token, platform, app_version)
  VALUES ('00000000-0000-0000-0000-000000009701', 'ExponentPushToken[ver]', 'ios', '0.4.1')
  ON CONFLICT (expo_push_token) DO UPDATE SET app_version = excluded.app_version$$, 'the app can still report a new version');
SELECT throws_ok('SELECT * FROM public.app_version_changes', '42501', NULL, 'app users cannot read the history');
RESET ROLE;
SELECT is((SELECT array_agg(change) FROM history), ARRAY['ios 0.3.2 > 0.4.1'], 'the upgrade is recorded with both versions');

UPDATE public.push_devices SET app_version = 'unknown' WHERE expo_push_token = 'ExponentPushToken[ver]';
UPDATE public.push_devices SET app_version = '0.4.1' WHERE expo_push_token = 'ExponentPushToken[ver]';
SELECT is((SELECT count(*)::integer FROM history), 1, 'an unreadable version records nothing');
UPDATE public.push_devices SET app_version = '0.5.0', user_id = '00000000-0000-0000-0000-000000009702' WHERE expo_push_token = 'ExponentPushToken[ver]';
SELECT is((SELECT count(*)::integer FROM history), 1, 'a phone passing to another account is not an upgrade');
UPDATE public.push_devices SET app_version = '0.4.1' WHERE expo_push_token = 'ExponentPushToken[ver]';
SELECT is((SELECT change FROM history WHERE user_id::text LIKE '%9702'), 'ios 0.5.0 > 0.4.1', 'going back a version is recorded too');
DELETE FROM auth.users WHERE id::text LIKE '%-00000000970_';
SELECT is((SELECT count(*)::integer FROM history), 0, 'history is deleted with the account');

SELECT * FROM finish();
ROLLBACK;
