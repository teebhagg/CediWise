BEGIN;
SELECT plan(11);

INSERT INTO auth.users(id) VALUES
  ('00000000-0000-0000-0000-000000000b01'),
  ('00000000-0000-0000-0000-000000000b02');

-- Saves one fact the way a background chat does, with the generation it read earlier.
CREATE FUNCTION pg_temp.save_fact(p_user uuid, p_fact text, p_generation bigint) RETURNS boolean LANGUAGE sql AS $$
  SELECT public.persist_ai_content(p_user, '2026-12-17-v1', 'user_context', jsonb_strip_nulls(jsonb_build_object(
    'summary', '', 'key_facts', jsonb_build_array(jsonb_build_object('value', p_fact, 'created_at_ms', 1)),
    'expected_memory_generation', p_generation,
    'expected_consent_event_id', (SELECT event_id FROM public.ai_privacy_consents WHERE user_id = p_user))));
$$;
CREATE FUNCTION pg_temp.facts(p_user uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT key_facts FROM public.ai_user_context WHERE user_id = p_user;
$$;
CREATE FUNCTION pg_temp.act_as(p_claims text) RETURNS text LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', p_claims, true);
$$;

SELECT ok(NOT has_table_privilege('authenticated', 'public.ai_memory_generations', 'SELECT,INSERT,UPDATE,DELETE'), 'people cannot read or change the number');
SELECT ok(NOT has_function_privilege('authenticated', 'public.persist_ai_content(uuid,text,text,jsonb)', 'EXECUTE'), 'people still cannot save memory directly');
SELECT ok(NOT has_function_privilege('anon', 'public.forget_ai_memory(text)', 'EXECUTE'), 'signed-out callers still cannot clear memory');

SELECT pg_temp.act_as('{"role":"service_role"}');
SELECT ok(pg_temp.save_fact('00000000-0000-0000-0000-000000000b01', 'Supports mother', 0), 'a save works before anything was forgotten');
SELECT ok(pg_temp.save_fact('00000000-0000-0000-0000-000000000b02', 'Paid weekly', 0), 'and for another person');

SELECT pg_temp.act_as('{"sub":"00000000-0000-0000-0000-000000000b01","role":"authenticated"}');
SELECT public.forget_ai_memory();
SELECT pg_temp.act_as('{"role":"service_role"}');
SELECT ok(NOT pg_temp.save_fact('00000000-0000-0000-0000-000000000b01', 'Supports mother', 0), 'a save that started before clearing is refused');
SELECT is(pg_temp.facts('00000000-0000-0000-0000-000000000b01'), NULL, 'so cleared memory stays cleared');
SELECT ok(pg_temp.save_fact('00000000-0000-0000-0000-000000000b01', 'Saving for a car', 1), 'a later chat can save again');

SELECT pg_temp.act_as('{"sub":"00000000-0000-0000-0000-000000000b01","role":"authenticated"}');
SELECT public.forget_ai_memory('Saving for a car');
SELECT pg_temp.act_as('{"role":"service_role"}');
SELECT ok(NOT pg_temp.save_fact('00000000-0000-0000-0000-000000000b01', 'Saving for a car', 1), 'removing one item stops older saves too');
SELECT is(pg_temp.facts('00000000-0000-0000-0000-000000000b01'), '[]'::jsonb, 'so the removed item stays removed');
SELECT ok(pg_temp.save_fact('00000000-0000-0000-0000-000000000b02', 'Paid weekly', 0), 'another person is not affected');

SELECT * FROM finish();
ROLLBACK;
