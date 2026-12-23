BEGIN;
SELECT plan(5);

-- a: reminders + device, b: reminders only, c: device only, d: reminders off + inactive device
INSERT INTO auth.users(id)
SELECT ('00000000-0000-0000-0000-00000000f00' || n)::uuid FROM generate_series(1,4) n;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

DELETE FROM public.profiles WHERE id::text LIKE '00000000-0000-0000-0000-00000000f00%';
INSERT INTO public.profiles (id, notification_preferences) VALUES
  ('00000000-0000-0000-0000-00000000f001', '{"N-REMINDER": true}'),
  ('00000000-0000-0000-0000-00000000f002', '{"N-REMINDER": true}'),
  ('00000000-0000-0000-0000-00000000f003', '{"N-REMINDER": false}'),
  ('00000000-0000-0000-0000-00000000f004', '{}');
INSERT INTO public.push_devices (user_id, expo_push_token, platform, is_active) VALUES
  ('00000000-0000-0000-0000-00000000f001', 'filter-token-1', 'ios', true),
  ('00000000-0000-0000-0000-00000000f001', 'filter-token-1b', 'ios', true),
  ('00000000-0000-0000-0000-00000000f003', 'filter-token-3', 'ios', true),
  ('00000000-0000-0000-0000-00000000f004', 'filter-token-4', 'ios', false);

CREATE FUNCTION pg_temp.listed(reminders boolean, device boolean) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(right(user_id::text, 1), ',' ORDER BY user_id), '')
  FROM public.list_ai_consent_user_ids('2026-12-17-v1', '00000000-0000-0000-0000-00000000f000', 500, reminders, device)
  WHERE user_id::text LIKE '00000000-0000-0000-0000-00000000f00%'
$$;

SELECT is(pg_temp.listed(false, false), '1,2,3,4', 'no filters lists everyone consented');
SELECT is(pg_temp.listed(true, false), '1,2', 'reminder filter keeps opted-in users');
SELECT is(pg_temp.listed(false, true), '1,3', 'device filter keeps users with an active device, once each');
SELECT is(pg_temp.listed(true, true), '1', 'both filters combine');
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.list_ai_consent_user_ids(text, uuid, integer, boolean, boolean)', 'EXECUTE'),
  'clients cannot list consented users');

SELECT * FROM finish();
ROLLBACK;
