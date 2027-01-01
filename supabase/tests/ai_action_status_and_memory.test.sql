BEGIN;
SELECT plan(17);

INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000000a01', 'authenticated', 'authenticated', 'ai-action-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000a02', 'authenticated', 'authenticated', 'ai-action-b@example.invalid', '');
INSERT INTO public.ai_chat_history (id, user_id, session_id, role, content, metadata) VALUES
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000a01', gen_random_uuid(), 'assistant',
   '{"type":"action","action":"create_debt","text":"Add it?","payload":{"name":"Ama"}}',
   '{"action_id":"00000000-0000-0000-0000-0000000000c1"}'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000a01', gen_random_uuid(), 'assistant',
   '{"type":"text","text":"Hi"}', NULL),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-000000000a01', gen_random_uuid(), 'assistant', 'Plain old reply', NULL);
INSERT INTO public.ai_user_context (user_id, summary, key_facts, preferences, session_summaries) VALUES
  ('00000000-0000-0000-0000-000000000a01', 'Supports mother',
   '[{"value":"Supports mother","created_at_ms":1},{"value":"Paid weekly","created_at_ms":2}]',
   '[{"value":"Snowball","created_at_ms":1}]', '[{"value":"Asked about food","created_at_ms":1}]'),
  ('00000000-0000-0000-0000-000000000a02', '', '[{"value":"Supports mother","created_at_ms":1}]', '[]', '[]');

SELECT ok(NOT has_function_privilege('anon', 'public.set_ai_action_status(uuid,text)', 'EXECUTE'), 'signed-out callers cannot set a status');
SELECT ok(NOT has_function_privilege('anon', 'public.forget_ai_memory(text)', 'EXECUTE'), 'signed-out callers cannot clear memory');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000a02","role":"authenticated"}', true);
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000c1', 'applied'), 'missing', 'another user cannot apply it');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000a01","role":"authenticated"}', true);
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000c1', 'applied'), 'ok', 'first confirm wins');
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000b1', 'applied'), 'applied', 'second confirm, by row ID, is refused');
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000c1', 'pending'), 'ok', 'a failed save releases it');
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000c1', 'applied'), 'ok', 'a released action can be retried');
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000c1', 'undone'), 'ok', 'an applied action can be undone');
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000c1', 'applied'), 'undone', 'an undone action cannot be applied again');
SELECT is(
  (SELECT content::jsonb FROM public.ai_chat_history WHERE id = '00000000-0000-0000-0000-0000000000b1'),
  '{"type":"action","action":"create_debt","text":"Add it?","payload":{"name":"Ama"},"status":"undone"}'::jsonb,
  'the rest of the message is unchanged');
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000b2', 'applied'), 'missing', 'a text reply has nothing to apply');
SELECT is(public.set_ai_action_status('00000000-0000-0000-0000-0000000000b3', 'applied'), 'missing', 'a plain old reply does not raise an error');

SELECT public.forget_ai_memory(' supports MOTHER ');
SELECT is(
  (SELECT jsonb_build_array(summary, key_facts->0->>'value', jsonb_array_length(key_facts), jsonb_array_length(preferences)) FROM public.ai_user_context),
  '["","Paid weekly",1,1]'::jsonb, 'one item is removed and the rest stay');
SELECT public.forget_ai_memory();
SELECT is((SELECT count(*) FROM public.ai_user_context), 0::bigint, 'clearing removes everything');

RESET ROLE;
SELECT is((SELECT count(*) FROM public.ai_user_context WHERE user_id = '00000000-0000-0000-0000-000000000a02'), 1::bigint, 'another user keeps their memory');
SELECT is((SELECT count(*) FROM cron.job WHERE jobname = 'ai-user-context-cleanup'), 0::bigint, 'the whole-row memory clean-up is gone');
SELECT ok((SELECT command NOT LIKE '%key_facts%' AND command NOT LIKE '%preferences%' AND command LIKE '%session_summaries%'
  FROM cron.job WHERE jobname = 'ai-cost-and-push-ledger-cleanup'), 'nightly clean-up only expires chat summaries');

SELECT * FROM finish();
ROLLBACK;
