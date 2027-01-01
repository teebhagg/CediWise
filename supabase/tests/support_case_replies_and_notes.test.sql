BEGIN;
SELECT plan(23);

INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000009901', 'authenticated', 'authenticated', 'case-note-user@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009902', 'authenticated', 'authenticated', 'case-note-admin@example.invalid', '');
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
CREATE TEMP TABLE note_case AS SELECT public.admin_create_support_case(
  '00000000-0000-0000-0000-000000009901', NULL, NULL, 'normal', 'support_request',
  '00000000-0000-0000-0000-000000009902', '00000000-0000-0000-0000-000000009903'
) AS case_id;

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.support_case_notes'::regclass), 'notes have row level security');
SELECT ok(NOT has_table_privilege('anon', 'public.support_case_notes', 'select'), 'anon cannot read notes');
SELECT ok(NOT has_table_privilege('authenticated', 'public.support_case_notes', 'select'), 'app users cannot read notes');
SELECT ok(has_table_privilege('service_role', 'public.support_case_notes', 'select'), 'the dashboard can read notes');
SELECT ok(NOT has_table_privilege('service_role', 'public.support_case_notes', 'insert, update, delete'), 'the dashboard cannot bypass the note RPC');
SELECT ok(NOT has_function_privilege('authenticated', 'public.admin_mark_support_case_waiting(uuid,uuid,uuid)', 'execute'), 'app users cannot change a case');
SELECT ok(public.admin_mark_support_case_waiting((SELECT case_id FROM note_case), '00000000-0000-0000-0000-000000009902', '00000000-0000-0000-0000-000000009911'), 'an open case moves to waiting after a reply');
SELECT ok(public.admin_mark_support_case_waiting((SELECT case_id FROM note_case), '00000000-0000-0000-0000-000000009902', '00000000-0000-0000-0000-000000009912'), 'a waiting case stays waiting');
SELECT is((SELECT count(*)::integer FROM public.support_case_events WHERE case_id = (SELECT case_id FROM note_case) AND event_type = 'updated'), 1, 'only the real change is logged');
UPDATE public.support_cases SET status = 'closed', closed_at = now() WHERE id = (SELECT case_id FROM note_case);
SELECT ok(NOT public.admin_mark_support_case_waiting((SELECT case_id FROM note_case), '00000000-0000-0000-0000-000000009902', '00000000-0000-0000-0000-000000009913'), 'a closed case is not moved');
SELECT ok((SELECT status = 'closed' AND closed_at IS NOT NULL FROM public.support_cases WHERE id = (SELECT case_id FROM note_case)), 'a case closed during the send stays closed');
UPDATE public.support_cases SET status = 'open', closed_at = NULL WHERE id = (SELECT case_id FROM note_case);

SELECT ok(NOT has_function_privilege('anon', 'public.admin_add_support_case_note(uuid,uuid,text,uuid)', 'execute'), 'anon cannot add notes');
SELECT ok(NOT has_function_privilege('authenticated', 'public.admin_add_support_case_note(uuid,uuid,text,uuid)', 'execute'), 'app users cannot add notes');

SELECT lives_ok($$SELECT public.admin_add_support_case_note('00000000-0000-0000-0000-000000009904', (SELECT case_id FROM note_case), '  Called back  ', '00000000-0000-0000-0000-000000009902')$$, 'an admin adds a note');
SELECT is((SELECT body FROM public.support_case_notes WHERE id = '00000000-0000-0000-0000-000000009904'), 'Called back', 'the note is stored trimmed');
SELECT lives_ok($$SELECT public.admin_add_support_case_note('00000000-0000-0000-0000-000000009904', (SELECT case_id FROM note_case), 'Called back', '00000000-0000-0000-0000-000000009902')$$, 'repeating a lost request succeeds');
SELECT is((SELECT count(*)::integer FROM public.support_case_notes), 1, 'repeating a lost request adds nothing');
SELECT throws_ok($$SELECT public.admin_add_support_case_note('00000000-0000-0000-0000-000000009904', (SELECT case_id FROM note_case), 'Different', '00000000-0000-0000-0000-000000009902')$$, '22023', NULL, 'a note ID cannot be reused for other text');
SELECT throws_ok($$SELECT public.admin_add_support_case_note('00000000-0000-0000-0000-000000009905', (SELECT case_id FROM note_case), '   ', '00000000-0000-0000-0000-000000009902')$$, '22023', NULL, 'blank notes are rejected');

SELECT lives_ok($$INSERT INTO public.email_campaigns (template_key, subject, message_body, audience_type, status, source, source_support_case_id)
  VALUES ('support_response', 'Reply', 'Reply', 'single', 'sent', 'support_case', (SELECT case_id FROM note_case))$$, 'an email can be linked to a case');

DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000009901';
SELECT is((SELECT count(*)::integer FROM public.support_case_notes), 0, 'deleting the account removes the notes');
SELECT ok(EXISTS (SELECT 1 FROM public.support_cases WHERE id = (SELECT case_id FROM note_case)), 'the case itself is retained');

UPDATE public.support_cases SET status = 'closed', closed_at = statement_timestamp() - interval '13 months';
SELECT private.purge_expired_support_cases();
SELECT is((SELECT source_support_case_id FROM public.email_campaigns WHERE subject = 'Reply'), NULL::uuid, 'purging a case unlinks its emails');

SELECT * FROM finish();
ROLLBACK;
