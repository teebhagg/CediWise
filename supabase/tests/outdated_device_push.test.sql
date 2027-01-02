BEGIN;
SELECT plan(14);

UPDATE public.app_versions SET is_active = false;
INSERT INTO public.app_versions (platform, version, is_active, requires_update) VALUES
  ('ios', '0.4.1', true, true), ('android', '0.4', true, true);
UPDATE public.push_devices SET is_active = false;
INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000009801', 'authenticated', 'authenticated', 'old-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009802', 'authenticated', 'authenticated', 'old-b@example.invalid', '');
INSERT INTO public.push_devices (id, user_id, expo_push_token, platform, app_version, is_active) VALUES
  ('00000000-0000-0000-0000-000000009811', '00000000-0000-0000-0000-000000009801', 'ExponentPushToken[old-1]', 'ios', '0.3.2', true),
  ('00000000-0000-0000-0000-000000009812', '00000000-0000-0000-0000-000000009801', 'ExponentPushToken[old-2]', 'ios', '0.4.1', true),
  ('00000000-0000-0000-0000-000000009813', '00000000-0000-0000-0000-000000009802', 'ExponentPushToken[old-3]', 'android', '0.4.0', true),
  ('00000000-0000-0000-0000-000000009814', '00000000-0000-0000-0000-000000009802', 'ExponentPushToken[old-4]', 'ios', '0.10.0', true),
  ('00000000-0000-0000-0000-000000009815', '00000000-0000-0000-0000-000000009802', 'ExponentPushToken[old-5]', 'android', 'unknown', true),
  ('00000000-0000-0000-0000-000000009816', '00000000-0000-0000-0000-000000009802', 'ExponentPushToken[old-6]', 'android', '0.1.0', false);

CREATE TEMP TABLE o AS SELECT * FROM public.create_announcement_campaign_snapshot('T', 'B', NULL, 'outdated_devices', NULL, NULL, NULL, NULL, NULL,
  '00000000-0000-0000-0000-000000009801', '00000000-0000-0000-0000-000000009821', repeat('a', 64));
SELECT is((SELECT array_agg(d.push_device_id::text) FROM public.announcement_deliveries d, o WHERE d.campaign_id = o.campaign_id),
  ARRAY['00000000-0000-0000-0000-000000009811'], 'only the active device below its platform''s latest version is queued');
SELECT is((SELECT eligible_device_count FROM o), 1, 'the preview counts that device');
SELECT is((SELECT candidate_user_count FROM o), 1, 'the preview counts its owner');
SELECT is((SELECT excluded_device_count FROM o), 0, 'up-to-date devices are not reported as excluded');
SELECT is((SELECT status FROM public.announcement_campaigns c, o WHERE c.id = o.campaign_id), 'draft', 'nothing is sent before confirmation');
SELECT is((SELECT count(*)::integer FROM public.announcement_campaign_recipients r, o WHERE r.campaign_id = o.campaign_id), 0, 'no inbox entry is created');
SELECT throws_like($$SELECT public.create_announcement_campaign_snapshot('T', 'B', NULL, 'outdated_devices', NULL, NULL, NULL,
  ARRAY['00000000-0000-0000-0000-000000009812']::uuid[], NULL,
  '00000000-0000-0000-0000-000000009801', '00000000-0000-0000-0000-000000009822', repeat('a', 64))$$, '%client-selected%', 'the caller cannot choose the devices');
SELECT lives_ok($$SELECT public.create_announcement_campaign_snapshot('T', 'B', NULL, 'all', NULL, 2, NULL, NULL, NULL,
  '00000000-0000-0000-0000-000000009801', '00000000-0000-0000-0000-000000009823', repeat('a', 64))$$, 'broadcasts still work');
SELECT is(public.app_version_parts('0.4'), ARRAY[0,4,0,0], 'short versions are padded');
SELECT ok(public.app_version_parts('1.0.0.1') < public.app_version_parts('1.0.0.2'), 'a fourth part counts');
SELECT ok(public.app_version_parts('1.0.0') < public.app_version_parts('1.0.0.2'), 'a missing fourth part is older');
SELECT is(public.app_version_parts('beta'), NULL, 'text that is not a version has no parts');

UPDATE public.announcement_campaigns c SET status = 'sent', sent_at = now() FROM o WHERE c.id = o.campaign_id;
GRANT SELECT ON o TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000009801","role":"authenticated"}', true);
SELECT is((SELECT count(*)::integer FROM public.announcement_campaigns c, o WHERE c.id = o.campaign_id), 0, 'the reminder never shows in the app inbox');
RESET ROLE;
SELECT ok(NOT has_function_privilege('authenticated', 'public.create_announcement_campaign_snapshot(text,text,text,text,uuid,integer,uuid[],uuid[],jsonb,uuid,uuid,text)', 'execute'), 'app users cannot prepare a push');

SELECT * FROM finish();
ROLLBACK;
