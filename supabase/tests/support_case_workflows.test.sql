BEGIN;
SELECT plan(38);

INSERT INTO auth.users (id, aud, role, email, encrypted_password)
VALUES
  ('00000000-0000-0000-0000-000000009801', 'authenticated', 'authenticated', 'support-case-user@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009802', 'authenticated', 'authenticated', 'support-case-admin@example.invalid', '');
INSERT INTO public.admin_users (user_id) VALUES ('00000000-0000-0000-0000-000000009802');

SELECT ok(to_regclass('public.support_cases') IS NOT NULL, 'support case table exists');
SELECT ok(to_regclass('public.support_case_events') IS NOT NULL, 'support case audit table exists');
SELECT ok(NOT has_table_privilege('anon', 'public.support_cases', 'select'), 'anon cannot read support cases');
SELECT ok(NOT has_table_privilege('authenticated', 'public.support_case_events', 'select'), 'authenticated users cannot read audit events');
SELECT ok(has_table_privilege('service_role', 'public.support_cases', 'select'), 'server role can list support cases');
SELECT ok(NOT has_table_privilege('service_role', 'public.support_case_events', 'update'), 'server role cannot rewrite immutable audit events');
SELECT ok(NOT has_table_privilege('service_role', 'private.support_case_update_requests', 'insert'), 'server role cannot write update request keys directly');
SELECT ok(NOT has_table_privilege('anon', 'private.support_case_update_requests', 'select'), 'anonymous users cannot read update request keys');
SELECT ok(NOT has_table_privilege('service_role', 'public.support_cases', 'insert'), 'server role cannot bypass the create RPC');
SELECT ok(NOT has_table_privilege('service_role', 'public.support_cases', 'delete'), 'server role cannot bypass retention through direct deletion');
SELECT ok(NOT has_function_privilege('anon', 'public.admin_create_support_case(uuid,uuid,uuid,text,text,uuid,uuid)', 'execute'), 'anon cannot create support cases');
SELECT ok(NOT has_function_privilege('authenticated', 'public.admin_update_support_case(uuid,jsonb,text,uuid)', 'execute'), 'authenticated users cannot update support cases');

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
CREATE TEMP TABLE created_support_case AS
SELECT public.admin_create_support_case(
  '00000000-0000-0000-0000-000000009801', NULL, NULL, 'normal', 'support_request',
  '00000000-0000-0000-0000-000000009802', '00000000-0000-0000-0000-000000009803'
) AS case_id;
SELECT ok((SELECT case_id IS NOT NULL FROM created_support_case), 'admin action creates a linked support case');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case)), 1, 'case creation appends its first audit event');
SELECT is((SELECT reason_code FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case)), 'support_request', 'audit event stores the fixed reason code');
SELECT is(public.admin_create_support_case(
  '00000000-0000-0000-0000-000000009801', NULL, NULL, 'normal', 'support_request',
  '00000000-0000-0000-0000-000000009802', '00000000-0000-0000-0000-000000009803'
), (SELECT case_id FROM created_support_case), 'replaying the same creation key returns the existing case');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case)), 1, 'replayed creation does not append a duplicate event');
SELECT throws_ok($$SELECT public.admin_create_support_case(
  '00000000-0000-0000-0000-000000009801', NULL, NULL, 'high', 'support_request',
  '00000000-0000-0000-0000-000000009802', '00000000-0000-0000-0000-000000009803'
)$$, '22023', NULL, 'reusing a creation key for a different request is rejected');
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000009801';
SELECT ok(EXISTS (SELECT 1 FROM public.support_cases WHERE id = (SELECT case_id FROM created_support_case)), 'user erasure preserves the case history until retention expiry');
SELECT is((SELECT user_id FROM public.support_cases WHERE id = (SELECT case_id FROM created_support_case)), NULL::uuid, 'user erasure removes the user link from the retained case');
SELECT is(public.admin_create_support_case(
  '00000000-0000-0000-0000-000000009801', NULL, NULL, 'normal', 'support_request',
  '00000000-0000-0000-0000-000000009802', '00000000-0000-0000-0000-000000009803'
), (SELECT case_id FROM created_support_case), 'replay after source unlink returns the retained case');

SELECT public.admin_update_support_case(
  (SELECT case_id FROM created_support_case),
  '{"status":"in_progress","priority":"high","assigneeUserId":"00000000-0000-0000-0000-000000009802","requestKey":"00000000-0000-0000-0000-000000009804"}'::jsonb,
  'technical_issue',
  '00000000-0000-0000-0000-000000009802'
);
SELECT is((SELECT status FROM public.support_cases WHERE id = (SELECT case_id FROM created_support_case)), 'in_progress', 'case status is updated');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case)), 2, 'case update appends an immutable audit event');
SELECT is((SELECT old_values->>'status' FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case) ORDER BY created_at DESC LIMIT 1), 'open', 'audit event captures prior case state');
SELECT is((SELECT new_values->>'priority' FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case) ORDER BY created_at DESC LIMIT 1), 'high', 'audit event captures updated case state');
SELECT lives_ok($$SELECT public.admin_update_support_case(
  (SELECT case_id FROM created_support_case),
  '{"status":"in_progress","priority":"high","assigneeUserId":"00000000-0000-0000-0000-000000009802","requestKey":"00000000-0000-0000-0000-000000009804"}'::jsonb,
  'technical_issue', '00000000-0000-0000-0000-000000009802'
)$$, 'replaying an already-applied update succeeds');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case)), 2, 'replayed update does not append a duplicate event');
SELECT throws_ok($$SELECT public.admin_update_support_case(
  (SELECT case_id FROM created_support_case), '{"status":"closed","requestKey":"00000000-0000-0000-0000-000000009804"}'::jsonb,
  'technical_issue', '00000000-0000-0000-0000-000000009802'
)$$, '22023', NULL, 'reusing an update key for a different change is rejected');
DELETE FROM public.admin_users WHERE user_id = '00000000-0000-0000-0000-000000009802';
SELECT lives_ok($$SELECT public.admin_update_support_case(
  (SELECT case_id FROM created_support_case), '{"status":"waiting","requestKey":"00000000-0000-0000-0000-000000009805"}'::jsonb,
  'technical_issue', '00000000-0000-0000-0000-000000009802'
)$$, 'a revoked assignee does not block an unrelated status update');
SELECT is((SELECT status FROM public.support_cases WHERE id = (SELECT case_id FROM created_support_case)), 'waiting', 'status update succeeds after assignee admin membership is removed');
SELECT lives_ok($$SELECT public.admin_update_support_case((SELECT case_id FROM created_support_case), '{"priority":"low"}'::jsonb, 'technical_issue', '00000000-0000-0000-0000-000000009802')$$, 'legacy update requests without retry keys remain compatible');
SELECT public.admin_update_support_case((SELECT case_id FROM created_support_case), '{"status":"resolved","requestKey":"00000000-0000-0000-0000-000000009806"}'::jsonb, 'technical_issue', '00000000-0000-0000-0000-000000009802');
SELECT lives_ok($$SELECT public.admin_update_support_case((SELECT case_id FROM created_support_case), '{"status":"in_progress","priority":"high","assigneeUserId":"00000000-0000-0000-0000-000000009802","requestKey":"00000000-0000-0000-0000-000000009804"}'::jsonb, 'technical_issue', '00000000-0000-0000-0000-000000009802')$$, 'a stale retry after a later update returns successfully');
SELECT is((SELECT status FROM public.support_cases WHERE id = (SELECT case_id FROM created_support_case)), 'resolved', 'stale retry does not overwrite a later same-field update');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case)), 5, 'stale retry does not append another audit event');
SELECT is(public.admin_create_support_case(
  '00000000-0000-0000-0000-000000009801', NULL, NULL, 'normal', 'support_request',
  '00000000-0000-0000-0000-000000009802', '00000000-0000-0000-0000-000000009803'
), (SELECT case_id FROM created_support_case), 'replay after case updates returns the original case');

UPDATE public.support_cases
SET status = 'closed', closed_at = statement_timestamp() - interval '13 months'
WHERE id = (SELECT case_id FROM created_support_case);
SELECT is(private.purge_expired_support_cases(), 1::bigint, 'retention purge removes cases closed for more than twelve months');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT case_id FROM created_support_case)), 0, 'case retention purge also removes its audit history');
SELECT is((SELECT count(*)::integer FROM private.support_case_update_requests WHERE case_id = (SELECT case_id FROM created_support_case)), 0, 'case retention purge removes update request keys');

SELECT * FROM finish();
ROLLBACK;
