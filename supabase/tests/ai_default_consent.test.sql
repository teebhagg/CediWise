BEGIN;
SELECT plan(9);

INSERT INTO auth.users(id) VALUES
  ('00000000-0000-0000-0000-000000000901'),
  ('00000000-0000-0000-0000-000000000902');
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.ai_privacy_consents
    WHERE user_id IN ('00000000-0000-0000-0000-000000000901', '00000000-0000-0000-0000-000000000902')
      AND consented AND policy_version = '2026-12-17-v1'),
  2, 'a new account has AI on without using it first');

SELECT is(
  (SELECT count(*)::int FROM public.list_ai_consent_user_ids('2026-12-17-v1', '00000000-0000-0000-0000-000000000900', 2)),
  2, 'users with no choice are selected for scheduled AI work');

SELECT is(
  (SELECT consented FROM public.ensure_default_ai_consent('00000000-0000-0000-0000-000000000901', '2026-12-17-v1')),
  true, 'a user with no choice gets consent by default');

SELECT ok(
  public.persist_ai_content('00000000-0000-0000-0000-000000000901', '2026-12-17-v1', 'user_context', jsonb_build_object(
    'summary', 'synthetic',
    'expected_consent_event_id', (SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000901'))),
  'default consent passes the persistence safeguard');

SELECT is(
  (SELECT allowed FROM public.reserve_ai_cost_budget('00000000-0000-0000-0000-000000000901', '2026-12-17-v1',
    '00000000-0000-0000-0000-000000000911', date_trunc('month', now())::date, 0.01, 1)),
  true, 'default consent passes the cost safeguard');

SELECT is(
  (SELECT policy_version FROM public.ensure_default_ai_consent('00000000-0000-0000-0000-000000000901', 'v2')),
  'v2', 'a default follows a policy change');

SELECT public.set_ai_privacy_consent('00000000-0000-0000-0000-000000000902', '2026-12-17-v1', false);

SELECT is(
  (SELECT consented FROM public.ensure_default_ai_consent('00000000-0000-0000-0000-000000000902', 'v2')),
  false, 'a withdrawal is never overwritten');

SELECT is(
  (SELECT count(*)::int FROM public.list_ai_consent_user_ids('2026-12-17-v1', '00000000-0000-0000-0000-000000000901', 1)
    WHERE user_id = '00000000-0000-0000-0000-000000000902'),
  0, 'a withdrawn user is not selected');

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.ensure_default_ai_consent(uuid, text)', 'EXECUTE'),
  'clients cannot write a default consent');

SELECT * FROM finish();
ROLLBACK;
