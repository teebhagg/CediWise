BEGIN;
SELECT plan(26);

INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000008901', 'authenticated', 'authenticated', 'mail-limit@example.invalid', '');
INSERT INTO public.email_campaigns (id, template_key, subject, message_body, audience_type, status, source, resume_at, paused_for_limit) VALUES
  ('00000000-0000-0000-0000-000000008911', 'general_update', 'S', 'B', 'selected_users', 'sending', 'users_tab', now() + interval '5 hours', true),
  ('00000000-0000-0000-0000-000000008912', 'general_update', 'S', 'B', 'selected_users', 'sending', 'users_tab', NULL, false);
INSERT INTO public.email_recipients (campaign_id, user_id, email, delivery_status) VALUES
  ('00000000-0000-0000-0000-000000008911', '00000000-0000-0000-0000-000000008901', 'waiting@example.invalid', 'queued'),
  ('00000000-0000-0000-0000-000000008911', '00000000-0000-0000-0000-000000008901', 'done@example.invalid', 'sent'),
  ('00000000-0000-0000-0000-000000008912', NULL, 'blocked@example.invalid', 'suppressed');

SELECT is(public.refresh_email_campaign_totals('00000000-0000-0000-0000-000000008911')->>'remaining', '1', 'one person is pending');
SELECT ok((SELECT resume_at IS NOT NULL AND paused_for_limit FROM public.email_campaigns WHERE id = '00000000-0000-0000-0000-000000008911'), 'a recount keeps the resume time while people are pending');

DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000008901';
SELECT is((SELECT delivery_status || ':' || error_code FROM public.email_recipients WHERE email = 'waiting@example.invalid'), 'suppressed:account_deleted', 'a deleted account is not emailed the next day');
SELECT is((SELECT delivery_status FROM public.email_recipients WHERE email = 'done@example.invalid'), 'sent', 'an email already sent keeps its result');
SELECT is(public.refresh_email_campaign_totals('00000000-0000-0000-0000-000000008911')->>'status', 'sent', 'the email finishes once nobody is pending');
SELECT ok((SELECT resume_at IS NULL AND NOT paused_for_limit FROM public.email_campaigns WHERE id = '00000000-0000-0000-0000-000000008911'), 'a finished email is never resumed');
SELECT is(public.refresh_email_campaign_totals('00000000-0000-0000-0000-000000008912')->>'status', 'failed', 'an email that reached nobody is not shown as sent');
SELECT is((SELECT schedule FROM cron.job WHERE jobname = 'resume-email-campaigns'), '2-59/5 * * * *', 'the resume job is scheduled');

-- Limits, stopping and deleted accounts while a request to Resend is in progress.
INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000008902', 'authenticated', 'authenticated', 'mail-limit-2@example.invalid', '');
INSERT INTO public.email_campaigns (id, template_key, subject, message_body, audience_type, status, source, resume_at) VALUES
  ('00000000-0000-0000-0000-000000008913', 'general_update', 'S', 'B', 'selected_users', 'sending', 'users_tab', now());
INSERT INTO public.email_recipients (id, campaign_id, user_id, email, delivery_status, error_code) VALUES
  ('00000000-0000-0000-0000-000000008921', '00000000-0000-0000-0000-000000008913', NULL, 'refused@example.invalid', 'failed', 'outcome_unknown'),
  ('00000000-0000-0000-0000-000000008922', '00000000-0000-0000-0000-000000008913', '00000000-0000-0000-0000-000000008902', 'deleted@example.invalid', 'failed', 'outcome_unknown'),
  ('00000000-0000-0000-0000-000000008923', '00000000-0000-0000-0000-000000008913', '00000000-0000-0000-0000-000000008902', 'failed@example.invalid', 'failed', 'http_500'),
  ('00000000-0000-0000-0000-000000008924', '00000000-0000-0000-0000-000000008913', NULL, 'inflight@example.invalid', 'failed', 'outcome_unknown');

SELECT ok(NOT has_function_privilege('authenticated', 'public.stop_email_campaign(uuid)', 'execute'), 'app users cannot stop an email');
SELECT ok(NOT has_function_privilege('authenticated', 'public.requeue_refused_email(uuid, text)', 'execute'), 'app users cannot requeue an email');
SET LOCAL ROLE service_role;
SELECT is(public.requeue_refused_email('00000000-0000-0000-0000-000000008921', 'http_500'), 'queued', 'a refused email waits for another try');
SELECT is(public.requeue_refused_email('00000000-0000-0000-0000-000000008921', NULL), NULL, 'only an email in progress can be requeued');
RESET ROLE;
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000008902';
SELECT is((SELECT error_code FROM public.email_recipients WHERE id = '00000000-0000-0000-0000-000000008923'), 'account_deleted', 'a deleted account cannot be retried');
SELECT is((SELECT error_code FROM public.email_recipients WHERE id = '00000000-0000-0000-0000-000000008922'), 'outcome_unknown', 'a send in progress keeps its marker');
SET LOCAL ROLE service_role;
SELECT is(public.requeue_refused_email('00000000-0000-0000-0000-000000008922', NULL), 'suppressed', 'an account deleted during the request is not emailed later');
SELECT is(public.stop_email_campaign('00000000-0000-0000-0000-000000008913'), 1, 'stopping cancels the people still pending');
SELECT is(public.requeue_refused_email('00000000-0000-0000-0000-000000008924', NULL), 'suppressed', 'a refusal after stopping does not bring the email back');
SELECT is((public.refresh_email_campaign_totals('00000000-0000-0000-0000-000000008913')->>'remaining')::integer, 0, 'a stopped email stays finished');
RESET ROLE;

-- An admin retries an unknown result after the account was deleted.
INSERT INTO auth.users (id, aud, role, email, encrypted_password) VALUES
  ('00000000-0000-0000-0000-000000008903', 'authenticated', 'authenticated', 'mail-limit-3@example.invalid', '');
INSERT INTO public.email_recipients (id, campaign_id, user_id, email, delivery_status, error_code)
SELECT ('00000000-0000-0000-0000-00000000894' || n)::uuid, '00000000-0000-0000-0000-000000008912', '00000000-0000-0000-0000-000000008903', 'unknown' || n || '@example.invalid', 'failed', 'outcome_unknown'
FROM generate_series(1, 2) n;
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000008903';
UPDATE public.email_recipients SET delivery_status = 'queued' WHERE id = '00000000-0000-0000-0000-000000008941';
SELECT is((SELECT delivery_status || ':' || error_code FROM public.email_recipients WHERE id = '00000000-0000-0000-0000-000000008941'), 'suppressed:account_deleted', 'a retry cannot requeue a deleted account');
UPDATE public.email_recipients SET delivery_status = 'sent', error_code = NULL WHERE id = '00000000-0000-0000-0000-000000008942';
SELECT is((SELECT delivery_status FROM public.email_recipients WHERE id = '00000000-0000-0000-0000-000000008942'), 'sent', 'an email that did go out is still recorded as sent');

-- The daily count, in a year with no other emails.
INSERT INTO public.email_recipients (id, campaign_id, email, delivery_status) SELECT
  ('00000000-0000-0000-0000-00000000893' || n)::uuid, '00000000-0000-0000-0000-000000008912', 'claim' || n || '@example.invalid', 'queued' FROM generate_series(1, 3) n;
SELECT ok(NOT has_function_privilege('authenticated', 'public.claim_email_recipient(uuid, integer, timestamptz, timestamptz)', 'execute'), 'app users cannot claim an email');
SET LOCAL ROLE service_role;
SELECT is(public.claim_email_recipient('00000000-0000-0000-0000-000000008931', 1, '2090-01-01Z', '2090-01-01 09:00Z'), 'claimed', 'the first email takes the only place');
SELECT is(public.claim_email_recipient('00000000-0000-0000-0000-000000008932', 1, '2090-01-01Z', '2090-01-01 09:00Z'), 'limit', 'an email still being sent already counts');
SELECT is(public.claim_email_recipient('00000000-0000-0000-0000-000000008931', NULL, '2090-01-01Z', '2090-01-01 09:00Z'), 'taken', 'nobody is claimed twice');
SELECT public.requeue_refused_email('00000000-0000-0000-0000-000000008931', NULL);
SELECT is(public.claim_email_recipient('00000000-0000-0000-0000-000000008932', 1, '2090-01-01Z', '2090-01-01 09:01Z'), 'claimed', 'a refused email gives its place back');
SELECT is(public.claim_email_recipient('00000000-0000-0000-0000-000000008933', 1, '2090-01-02Z', '2090-01-02 00:02Z'), 'claimed', 'the count starts again the next day');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
