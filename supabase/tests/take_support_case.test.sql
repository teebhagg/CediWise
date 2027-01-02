BEGIN;
SELECT plan(17);

INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000009901', 'authenticated', 'authenticated', 'take-customer@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009902', 'authenticated', 'authenticated', 'take-admin-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009903', 'authenticated', 'authenticated', 'take-admin-b@example.invalid', '');
INSERT INTO public.admin_users (user_id) VALUES
  ('00000000-0000-0000-0000-000000009902'), ('00000000-0000-0000-0000-000000009903');

SELECT ok(NOT has_function_privilege('anon', 'public.admin_take_support_case(uuid,uuid,uuid)', 'execute'), 'anon cannot take cases');
SELECT ok(NOT has_function_privilege('authenticated', 'public.admin_take_support_case(uuid,uuid,uuid)', 'execute'), 'signed-in users cannot take cases');
SELECT ok(NOT has_function_privilege('authenticated', 'private.admin_take_support_case(uuid,uuid,uuid)', 'execute'), 'signed-in users cannot call the private function');
SELECT ok(has_function_privilege('service_role', 'public.admin_take_support_case(uuid,uuid,uuid)', 'execute'), 'the server can take cases');

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
CREATE TEMP TABLE c AS SELECT public.admin_create_support_case(
  '00000000-0000-0000-0000-000000009901', NULL, NULL, 'high', 'billing_question',
  '00000000-0000-0000-0000-000000009902', '00000000-0000-0000-0000-000000009904') AS id;

SELECT lives_ok($$SELECT public.admin_take_support_case((SELECT id FROM c), '00000000-0000-0000-0000-000000009905', '00000000-0000-0000-0000-000000009902')$$, 'an admin takes an unassigned case');
SELECT results_eq($$SELECT assignee_user_id, status, priority FROM public.support_cases WHERE id = (SELECT id FROM c)$$,
  $$VALUES ('00000000-0000-0000-0000-000000009902'::uuid, 'in_progress', 'high')$$, 'the case is assigned and started');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT id FROM c) AND event_type = 'updated' AND reason_code = 'billing_question'), 1, 'the history records it under the reason the case was opened');
SELECT lives_ok($$SELECT public.admin_take_support_case((SELECT id FROM c), '00000000-0000-0000-0000-000000009905', '00000000-0000-0000-0000-000000009902')$$, 'a retry succeeds');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT id FROM c)), 2, 'a retry adds no history');
SELECT throws_ok($$SELECT public.admin_take_support_case((SELECT id FROM c), '00000000-0000-0000-0000-000000009906', '00000000-0000-0000-0000-000000009903')$$,
  'P0001', 'Someone else has already taken this case. Refresh to see who.', 'a second admin is refused');
SELECT is((SELECT assignee_user_id FROM public.support_cases WHERE id = (SELECT id FROM c)), '00000000-0000-0000-0000-000000009902'::uuid, 'the first admin keeps the case');

SELECT public.admin_update_support_case((SELECT id FROM c), '{"status":"waiting","assigneeUserId":null}'::jsonb, 'other', '00000000-0000-0000-0000-000000009902');
SELECT public.admin_take_support_case((SELECT id FROM c), '00000000-0000-0000-0000-000000009907', '00000000-0000-0000-0000-000000009903');
SELECT results_eq($$SELECT assignee_user_id, status FROM public.support_cases WHERE id = (SELECT id FROM c)$$,
  $$VALUES ('00000000-0000-0000-0000-000000009903'::uuid, 'waiting')$$, 'taking a waiting case keeps it waiting');
SELECT throws_ok($$SELECT public.admin_take_support_case('00000000-0000-0000-0000-000000009999', '00000000-0000-0000-0000-000000009908', '00000000-0000-0000-0000-000000009902')$$, 'P0002', NULL, 'a missing case is reported');

SELECT public.admin_update_support_case((SELECT id FROM c), '{"assigneeUserId":null}'::jsonb, 'other', '00000000-0000-0000-0000-000000009902');
SELECT throws_ok($$SELECT public.admin_take_support_case((SELECT id FROM c), '00000000-0000-0000-0000-000000009909', '00000000-0000-0000-0000-000000009901')$$, '22023', NULL, 'only an administrator can take a case');
SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT throws_ok($$SELECT private.admin_take_support_case((SELECT id FROM c), '00000000-0000-0000-0000-000000009910', '00000000-0000-0000-0000-000000009902')$$, '42501', NULL, 'the function itself requires the server role');

SELECT results_eq(
  $$SELECT p FROM unnest(ARRAY['normal', 'urgent', 'low', 'high']) AS p
    ORDER BY public.priority_rank(jsonb_populate_record(NULL::public.support_cases, jsonb_build_object('priority', p))) DESC$$,
  $$VALUES ('urgent'), ('high'), ('normal'), ('low')$$, 'cases sort by urgency');
SELECT ok(NOT has_function_privilege('authenticated', 'public.priority_rank(public.support_cases)', 'execute'), 'signed-in users cannot call the sort helper');

SELECT * FROM finish();
ROLLBACK;
