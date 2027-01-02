BEGIN;
SELECT plan(37);

INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000008801', 'authenticated', 'authenticated', 'inbox-user@example.invalid', '');
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

CREATE FUNCTION pg_temp.receive(p_id text, p_from text, p_extra jsonb DEFAULT '{}') RETURNS uuid LANGUAGE sql AS $$
  SELECT public.record_inbound_support_email(jsonb_build_object(
    'providerEmailId', p_id, 'fromEmail', p_from, 'subject', 'Help', 'bodyText', 'Hello', 'senderVerified', true) || p_extra);
$$;
CREATE FUNCTION pg_temp.status(p_case uuid) RETURNS text LANGUAGE sql AS $$ SELECT status FROM public.support_cases WHERE id = p_case $$;

SELECT ok(NOT has_table_privilege('anon', 'public.support_inbound_emails', 'select'), 'anon cannot read customer replies');
SELECT ok(NOT has_table_privilege('authenticated', 'public.support_inbound_emails', 'select'), 'app users cannot read customer replies');
SELECT ok(NOT has_table_privilege('authenticated', 'public.email_suppressions', 'select'), 'app users cannot read blocked addresses');
SELECT ok(NOT has_table_privilege('service_role', 'public.support_inbound_emails', 'insert, delete'), 'the dashboard cannot forge or delete replies');
SELECT ok(NOT has_column_privilege('service_role', 'public.support_inbound_emails', 'body_text', 'update'), 'the dashboard cannot alter a reply');
SELECT ok(has_column_privilege('service_role', 'public.support_inbound_emails', 'read_at', 'update'), 'the dashboard can mark a reply read');
SELECT ok(NOT has_function_privilege('anon', 'public.record_inbound_support_email(jsonb)', 'execute'), 'anon cannot file replies');
SELECT ok(NOT has_function_privilege('authenticated', 'public.record_email_delivery_event(jsonb)', 'execute'), 'app users cannot report bounces');
SELECT ok(NOT has_function_privilege('authenticated', 'public.set_email_suppression(text,text,timestamptz)', 'execute'), 'app users cannot change blocks');

CREATE TEMP TABLE c AS SELECT pg_temp.receive('in-1', 'Inbox-User@example.invalid') AS id;
SELECT is((SELECT user_id FROM public.support_cases WHERE id = (SELECT id FROM c)), '00000000-0000-0000-0000-000000008801'::uuid, 'a verified sender is linked to their account');
SELECT is(pg_temp.receive('in-1', 'inbox-user@example.invalid'), (SELECT id FROM c), 'a repeated webhook returns the same case');
SELECT is((SELECT count(*)::integer FROM public.support_inbound_emails), 1, 'a repeated webhook stores nothing');
SELECT is(pg_temp.receive('in-2', 'inbox-user@example.invalid'), (SELECT id FROM c), 'another email joins the open case');

UPDATE public.support_cases SET status = 'resolved', closed_at = statement_timestamp();
SELECT is(pg_temp.receive('in-3', 'inbox-user@example.invalid', '{"isAutomatic": true}'), (SELECT id FROM c), 'an automatic reply is filed with the case');
SELECT is(pg_temp.status((SELECT id FROM c)), 'resolved', 'an automatic reply does not reopen the case');
SELECT lives_ok($$SELECT pg_temp.receive('in-4', 'inbox-user@example.invalid')$$, 'a real reply arrives');
SELECT ok((SELECT status = 'open' AND closed_at IS NULL FROM public.support_cases WHERE id = (SELECT id FROM c)), 'a real reply reopens a resolved case');

CREATE TEMP TABLE forged AS SELECT pg_temp.receive('in-5', 'inbox-user@example.invalid', '{"senderVerified": false}') AS id;
SELECT ok((SELECT id FROM forged) <> (SELECT id FROM c) AND (SELECT user_id IS NULL FROM public.support_cases WHERE id = (SELECT id FROM forged)), 'an unverified sender is not linked to the account or its case');
SELECT is(pg_temp.receive('in-6', 'robot@example.invalid', '{"isAutomatic": true}'), NULL::uuid, 'an unknown automatic message opens no case');

INSERT INTO public.email_campaigns (id, template_key, subject, message_body, audience_type, status, source, source_support_case_id)
VALUES ('00000000-0000-0000-0000-000000008810', 'support_response', 'Re', 'Re', 'single', 'sent', 'support_case', (SELECT id FROM c));
INSERT INTO public.email_recipients (id, campaign_id, user_id, email, delivery_status, provider_message_id)
VALUES ('00000000-0000-0000-0000-000000008811', '00000000-0000-0000-0000-000000008810', '00000000-0000-0000-0000-000000008801', 'inbox-user@example.invalid', 'sent', 'out-1');
SELECT is(pg_temp.receive('in-7', 'work@example.invalid', '{"recipientId": "00000000-0000-0000-0000-000000008811", "senderVerified": false}'), (SELECT id FROM c), 'the private reply address finds the case');
SELECT ok((SELECT from_other_address FROM public.support_inbound_emails WHERE provider_email_id = 'in-7'), 'a reply from another address is flagged');
UPDATE public.support_cases SET status = 'closed', closed_at = statement_timestamp() WHERE id = (SELECT id FROM c);
SELECT ok(pg_temp.receive('in-8', 'inbox-user@example.invalid', '{"recipientId": "00000000-0000-0000-0000-000000008811"}') <> (SELECT id FROM c), 'a reply to a closed case opens a new one');

SELECT public.record_email_delivery_event('{"status":"bounced","blockReason":"bounce","providerEmailId":"out-1","emails":["Inbox-User@example.invalid"],"message":"No such mailbox"}');
SELECT is((SELECT delivery_status FROM public.email_recipients WHERE provider_message_id = 'out-1'), 'bounced', 'a bounce updates the recipient');
SELECT is((SELECT status FROM public.email_campaigns WHERE id = '00000000-0000-0000-0000-000000008810'), 'failed', 'a bounce updates the email totals');
SELECT is((SELECT reason FROM public.email_suppressions WHERE email = 'inbox-user@example.invalid'), 'bounce', 'a permanent bounce blocks the address');
SELECT public.set_email_suppression('inbox-user@example.invalid', NULL);
SELECT ok(NOT EXISTS (SELECT 1 FROM public.email_suppressions), 'unblocking in Resend unblocks here');
SELECT public.record_email_delivery_event('{"status":"bounced","blockReason":null,"providerEmailId":"other","emails":["soft@example.invalid"]}');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.email_suppressions), 'a temporary bounce does not block the address');

-- Resend retries failed webhooks, so events can arrive out of order.
SELECT public.set_email_suppression('order@example.invalid', 'bounce', now() - interval '3 hours');
SELECT public.set_email_suppression('order@example.invalid', NULL, now() - interval '2 hours');
SELECT public.set_email_suppression('order@example.invalid', 'bounce', now() - interval '3 hours');
SELECT public.record_email_delivery_event(jsonb_build_object('status', 'bounced', 'blockReason', 'bounce', 'providerEmailId', 'other',
  'emails', jsonb_build_array('order@example.invalid'), 'eventAt', now() - interval '3 hours'));
SELECT ok(NOT EXISTS (SELECT 1 FROM public.email_suppressions WHERE email = 'order@example.invalid'), 'a late block does not undo a newer unblock');
SELECT public.set_email_suppression('order@example.invalid', 'complaint', now() - interval '1 hour');
SELECT public.set_email_suppression('order@example.invalid', NULL, now() - interval '2 hours');
SELECT is((SELECT reason FROM public.email_suppressions WHERE email = 'order@example.invalid'), 'complaint', 'a late unblock does not undo a newer block');

-- Writing in before registering, then again with an account.
CREATE TEMP TABLE early AS SELECT pg_temp.receive('in-9', 'early@example.invalid') AS id;
INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000008802', 'authenticated', 'authenticated', 'early@example.invalid', '');
SELECT is(pg_temp.receive('in-10', 'early@example.invalid', '{"senderVerified": false}'), (SELECT id FROM early), 'an unverified sender joins the case without an account');
SELECT is((SELECT user_id FROM public.support_cases WHERE id = (SELECT id FROM early)), NULL, 'an unverified sender does not link it');
SELECT is(pg_temp.receive('in-11', 'early@example.invalid'), (SELECT id FROM early), 'a verified sender continues the same case');
SELECT is((SELECT user_id FROM public.support_cases WHERE id = (SELECT id FROM early)), '00000000-0000-0000-0000-000000008802'::uuid, 'and it is linked to the new account');
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000008802';
SELECT is((SELECT count(*)::integer FROM public.support_inbound_emails WHERE case_id = (SELECT id FROM early)), 0, 'so deleting that account removes the earlier messages too');

DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000008801';
SELECT is((SELECT count(*)::integer FROM public.support_inbound_emails WHERE case_id = (SELECT id FROM c)), 0, 'deleting the account removes their messages');
SELECT is((SELECT contact_email FROM public.support_cases WHERE id = (SELECT id FROM c)), NULL, 'deleting the account removes the contact address');
UPDATE public.support_inbound_emails SET received_at = statement_timestamp() - interval '31 days' WHERE case_id IS NULL;
SELECT private.purge_expired_support_cases();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.support_inbound_emails WHERE case_id IS NULL), 'old automatic messages are purged');

SELECT * FROM finish();
ROLLBACK;
