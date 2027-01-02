BEGIN;
SELECT plan(9);

INSERT INTO public.email_campaigns (id, template_key, subject, message_body, audience_type, status, source)
VALUES ('00000000-0000-0000-0000-000000008701', 'general_update', 'S', 'B', 'selected_users', 'sending', 'users_tab');
INSERT INTO public.email_recipients (campaign_id, email, delivery_status) VALUES
  ('00000000-0000-0000-0000-000000008701', 'a@example.invalid', 'sent'),
  ('00000000-0000-0000-0000-000000008701', 'b@example.invalid', 'bounced'),
  ('00000000-0000-0000-0000-000000008701', 'c@example.invalid', 'suppressed'),
  ('00000000-0000-0000-0000-000000008701', 'd@example.invalid', 'queued');
INSERT INTO public.sms_campaigns (id, template_key, message, audience_type, status, source)
VALUES ('00000000-0000-0000-0000-000000008702', 'general_update', 'M', 'selected_users', 'sending', 'users_tab');
INSERT INTO public.sms_recipients (campaign_id, phone, delivery_status) VALUES
  ('00000000-0000-0000-0000-000000008702', '+233200000001', 'sent');

SELECT ok(NOT has_function_privilege('anon', 'public.refresh_email_campaign_totals(uuid)', 'execute'), 'anon cannot recount emails');
SELECT ok(NOT has_function_privilege('authenticated', 'public.refresh_email_campaign_totals(uuid)', 'execute'), 'app users cannot recount emails');
SELECT ok(NOT has_function_privilege('authenticated', 'public.refresh_sms_campaign_totals(uuid)', 'execute'), 'app users cannot recount SMS');

SET LOCAL ROLE service_role;
SELECT is(public.refresh_email_campaign_totals('00000000-0000-0000-0000-000000008701'),
  '{"remaining": 1, "sent": 1, "failed": 1, "status": "sending"}'::jsonb, 'people still queued keep the email sending');
UPDATE public.email_recipients SET delivery_status = 'sent' WHERE email = 'd@example.invalid';
SELECT is(public.refresh_email_campaign_totals('00000000-0000-0000-0000-000000008701')->>'status', 'partial_failed', 'a finished email with a bounce is partly failed');
SELECT ok((SELECT success_count = 2 AND failure_count = 1 AND sent_at IS NOT NULL FROM public.email_campaigns WHERE id = '00000000-0000-0000-0000-000000008701'), 'the totals are saved');
SELECT is(public.refresh_sms_campaign_totals('00000000-0000-0000-0000-000000008702')->>'status', 'sent', 'a finished SMS is sent');
UPDATE public.sms_recipients SET delivery_status = 'failed' WHERE campaign_id = '00000000-0000-0000-0000-000000008702';
SELECT is(public.refresh_sms_campaign_totals('00000000-0000-0000-0000-000000008702')->>'status', 'failed', 'an SMS nobody got is failed');
SELECT throws_ok($$SELECT public.refresh_sms_campaign_totals('00000000-0000-0000-0000-0000000087ff')$$, 'P0002', NULL, 'an unknown campaign is refused');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
