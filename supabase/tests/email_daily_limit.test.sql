BEGIN;
SELECT plan(8);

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

SELECT * FROM finish();
ROLLBACK;
