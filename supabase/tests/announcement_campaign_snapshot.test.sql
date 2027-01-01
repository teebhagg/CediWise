BEGIN;
SELECT plan(9);

INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000009901', 'authenticated', 'authenticated', 'push-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009902', 'authenticated', 'authenticated', 'push-b@example.invalid', '');
INSERT INTO public.push_devices (id, user_id, expo_push_token, platform) VALUES
  ('00000000-0000-0000-0000-000000009911', '00000000-0000-0000-0000-000000009901', 'ExponentPushToken[tap-a]', 'android');

SELECT lives_ok($$SELECT public.create_announcement_campaign_snapshot('T', 'B', NULL, 'all', NULL, 2, NULL, NULL, NULL,
  '00000000-0000-0000-0000-000000009901', '00000000-0000-0000-0000-000000009921', repeat('a', 64))$$, 'a broadcast can be prepared');
SELECT lives_ok($$SELECT public.create_announcement_campaign_snapshot('T', 'B', NULL, 'single_user', '00000000-0000-0000-0000-000000009901', 1, NULL, NULL, NULL,
  '00000000-0000-0000-0000-000000009901', '00000000-0000-0000-0000-000000009922', repeat('a', 64))$$, 'a single-user push can be prepared');

CREATE TEMP TABLE g AS SELECT * FROM public.create_announcement_campaign_snapshot('T', 'B', NULL, 'selected_group', NULL, 2,
  ARRAY['00000000-0000-0000-0000-000000009901', '00000000-0000-0000-0000-000000009902']::uuid[],
  ARRAY['00000000-0000-0000-0000-000000009911']::uuid[],
  '[{"userId":"00000000-0000-0000-0000-000000009901","displayLabel":"A"},{"userId":"00000000-0000-0000-0000-000000009902","displayLabel":"B"}]',
  '00000000-0000-0000-0000-000000009901', '00000000-0000-0000-0000-000000009923', repeat('a', 64));
SELECT is((SELECT recipient_user_count FROM g), 1, 'only people with a device are counted as reachable');
SELECT is((SELECT excluded_user_count FROM g), 1, 'people without a device are counted as excluded');
SELECT is((SELECT array_agg(user_id::text) FROM public.announcement_campaign_recipients r, g WHERE r.campaign_id = g.campaign_id AND is_eligible_for_inbox),
  ARRAY['00000000-0000-0000-0000-000000009901'], 'only reachable people get the message in their inbox');
SELECT is((SELECT count(*)::integer FROM public.announcement_deliveries d, g WHERE d.campaign_id = g.campaign_id), 1, 'only the chosen device is queued');
SELECT is((SELECT status FROM public.announcement_campaigns c, g WHERE c.id = g.campaign_id), 'draft', 'nothing is sent before confirmation');
SELECT ok(NOT has_function_privilege('authenticated', 'public.create_announcement_campaign_snapshot(text,text,text,text,uuid,integer,uuid[],uuid[],jsonb,uuid,uuid,text)', 'execute'), 'app users cannot prepare a push');
SELECT ok(has_function_privilege('service_role', 'public.create_announcement_campaign_snapshot(text,text,text,text,uuid,integer,uuid[],uuid[],jsonb,uuid,uuid,text)', 'execute'), 'the dashboard can prepare a push');

SELECT * FROM finish();
ROLLBACK;
