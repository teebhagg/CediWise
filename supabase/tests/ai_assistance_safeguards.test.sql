BEGIN;

SELECT plan(38);

INSERT INTO auth.users (id, aud, role, email, encrypted_password)
VALUES ('00000000-0000-0000-0000-000000000811', 'authenticated', 'authenticated', 'ai-safeguards@example.invalid', '');

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

SELECT lives_ok(
  $$ SELECT public.set_ai_privacy_consent('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', true) $$,
  'service role can record explicit consent'
);
SELECT is(
  (SELECT e.event_type FROM public.ai_privacy_consents c JOIN public.ai_privacy_consent_events e ON e.id = c.event_id WHERE c.user_id = '00000000-0000-0000-0000-000000000811'),
  'granted',
  'latest consent event records the grant'
);
SELECT is(
  (SELECT consented FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'),
  true,
  'current consent state is available for fail-closed API checks'
);
CREATE TEMP TABLE ai_test_initial_consent_event (event_id uuid) ON COMMIT DROP;
INSERT INTO ai_test_initial_consent_event(event_id)
SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811';
SELECT is(
  public.prune_ai_memory_entries(
    jsonb_build_array(
      jsonb_build_object('value', 'expired', 'created_at_ms', 99),
      jsonb_build_object('value', 'fresh', 'created_at_ms', 101),
      'legacy-without-an-item-timestamp'
    ),
    100
  ),
  jsonb_build_array(jsonb_build_object('value', 'fresh', 'created_at_ms', 101)),
  'memory cleanup retains only entries with a fresh item-level timestamp'
);

SELECT is(
  (SELECT allowed FROM public.reserve_ai_cost_budget('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', '00000000-0000-0000-0000-000000000821', date_trunc('month', now())::date, 0.06, 0.10)),
  true,
  'first provider cost reservation is accepted'
);
SELECT is(
  (SELECT allowed FROM public.reserve_ai_cost_budget('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', '00000000-0000-0000-0000-000000000822', date_trunc('month', now())::date, 0.05, 0.10)),
  false,
  'concurrent reservation beyond the monthly ceiling is rejected'
);
SELECT is(public.release_ai_cost_reservation('00000000-0000-0000-0000-000000000821'), true, 'failed provider request releases its reservation');
SELECT is(public.release_ai_cost_reservation('00000000-0000-0000-0000-000000000821'), false, 'reservation release is idempotent');
SELECT is(
  (SELECT allowed FROM public.reserve_ai_cost_budget('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', '00000000-0000-0000-0000-000000000823', date_trunc('month', now())::date, 0.05, 0.10)),
  true,
  'released budget becomes available again'
);
SELECT is(
  public.complete_ai_cost_reservation('00000000-0000-0000-0000-000000000823', 'ai-chat', 'openai/gpt-oss-20b', 1000, 500, 0.000225, 80),
  true,
  'successful provider call settles its reservation'
);
SELECT is(
  (SELECT cost_usd FROM public.ai_cost_log WHERE request_id = '00000000-0000-0000-0000-000000000823'),
  0.000225::numeric,
  'settlement records actual cost once'
);
SELECT is(
  (SELECT allowed FROM public.reserve_ai_cost_budget('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', '00000000-0000-0000-0000-000000000824', date_trunc('month', now())::date, 0.05, 0.10)),
  true,
  'in-flight provider request reserves its monthly maximum'
);

SELECT is(
  (SELECT allowed FROM public.claim_ai_notification_delivery('00000000-0000-0000-0000-000000000811', 'N-AI-NUDGE', date '2026-12-11', 72, 2, '2026-12-11-v1', (SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'))),
  true,
  'first eligible AI push is claimed'
);
SELECT is(
  public.complete_ai_notification_delivery(
    (SELECT id FROM public.ai_notification_deliveries WHERE user_id = '00000000-0000-0000-0000-000000000811' AND notification_type = 'N-AI-NUDGE' AND status = 'pending'),
    'sent',
    'ticket-test-1',
    NULL
  ),
  true,
  'successful Expo ticket commits the delivery'
);
SELECT is(
  (SELECT reason FROM public.claim_ai_notification_delivery('00000000-0000-0000-0000-000000000811', 'N-02', date '2026-12-11', 48, 1)),
  'daily_cap',
  'daily cap blocks a second notification when configured to one'
);
SELECT is(
  (SELECT allowed FROM public.claim_ai_notification_delivery('00000000-0000-0000-0000-000000000811', 'N-02', date '2026-12-11', 48, 2)),
  true,
  'daily cap permits the second notification'
);
SELECT is(
  public.complete_ai_notification_delivery(
    (SELECT id FROM public.ai_notification_deliveries WHERE user_id = '00000000-0000-0000-0000-000000000811' AND notification_type = 'N-02' AND status = 'pending'),
    'sent',
    'ticket-test-2',
    NULL
  ),
  true,
  'cash-flow push can be committed'
);

SELECT is(
  public.persist_ai_content('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', 'chat_turn', jsonb_build_object('session_id','00000000-0000-0000-0000-000000000831','user_content','synthetic financial prompt','assistant_content','synthetic response','expected_consent_event_id',(SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'))),
  true,
  'current consent permits atomic chat persistence'
);
SELECT is(
  public.persist_ai_content('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', 'user_context', jsonb_build_object('summary','synthetic summary','expected_consent_event_id',(SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'))),
  true,
  'current consent permits memory persistence'
);
SELECT is(
  public.persist_ai_content('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', 'analysis_cache', jsonb_build_object('input_hash','synthetic-hash','model_used','openai/gpt-oss-20b','result','{}'::jsonb,'expected_consent_event_id',(SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'))),
  true,
  'current consent permits analysis cache persistence'
);

SELECT lives_ok(
  $$ SELECT public.set_ai_privacy_consent('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', false) $$,
  'service role can record withdrawal'
);
SELECT is(
  (SELECT e.event_type FROM public.ai_privacy_consents c JOIN public.ai_privacy_consent_events e ON e.id = c.event_id WHERE c.user_id = '00000000-0000-0000-0000-000000000811'),
  'withdrawn',
  'latest consent event blocks future processing'
);
SELECT is(
  (SELECT consented FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'),
  false,
  'current consent state is withdrawn'
);
SELECT is(
  public.persist_ai_content('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', 'chat_turn', jsonb_build_object('session_id','00000000-0000-0000-0000-000000000831','user_content','must not persist','assistant_content','must not persist','expected_consent_event_id',(SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'))),
  false,
  'withdrawn consent blocks future AI persistence'
);
SELECT is((SELECT status FROM public.ai_cost_reservations WHERE id = '00000000-0000-0000-0000-000000000824'), 'unknown', 'withdrawal preserves in-flight spend as an unknown reservation');
SELECT is((SELECT count(*) FROM public.ai_chat_history WHERE user_id = '00000000-0000-0000-0000-000000000811'), 0::bigint, 'withdrawal deletes chat content');
SELECT is((SELECT count(*) FROM public.ai_user_context WHERE user_id = '00000000-0000-0000-0000-000000000811'), 0::bigint, 'withdrawal deletes AI memory');
SELECT is((SELECT count(*) FROM public.ai_analysis_cache WHERE user_id = '00000000-0000-0000-0000-000000000811'), 0::bigint, 'withdrawal deletes cached analysis');
SELECT is((SELECT user_id FROM public.ai_cost_log WHERE request_id = '00000000-0000-0000-0000-000000000823'), NULL::uuid, 'withdrawal removes the user link from cost audit data');
SELECT is((SELECT spent_usd FROM public.ai_monthly_cost_usage WHERE user_id = '00000000-0000-0000-0000-000000000811' AND usage_month = date_trunc('month', now())::date), 0.000225::numeric, 'withdrawal keeps only the current-month cap total until expiry');
SELECT is((SELECT count(*) FROM public.ai_notification_deliveries WHERE user_id = '00000000-0000-0000-0000-000000000811' AND notification_type = 'N-AI-NUDGE'), 0::bigint, 'withdrawal deletes AI nudge delivery history');
SELECT is((SELECT count(*) FROM public.ai_notification_deliveries WHERE user_id = '00000000-0000-0000-0000-000000000811' AND notification_type = 'N-02'), 1::bigint, 'withdrawal preserves non-AI cash-flow delivery evidence');
SELECT is(
  (SELECT allowed FROM public.claim_ai_notification_delivery('00000000-0000-0000-0000-000000000811', 'N-AI-NUDGE', date '2026-12-11', 72, 2, '2026-12-11-v1', (SELECT event_id FROM public.ai_privacy_consents WHERE user_id = '00000000-0000-0000-0000-000000000811'))),
  false,
  'withdrawn consent blocks a new AI nudge claim'
);

SELECT lives_ok(
  $$ SELECT public.set_ai_privacy_consent('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', true) $$,
  'user can explicitly re-consent after withdrawal'
);
SELECT is(
  (SELECT allowed FROM public.reserve_ai_cost_budget('00000000-0000-0000-0000-000000000811', '2026-12-11-v1', '00000000-0000-0000-0000-000000000825', date_trunc('month', now())::date, 0.06, 0.10)),
  false,
  're-consent cannot reset current-month spent and uncertain provider costs'
);
SELECT is(
  (SELECT allowed FROM public.claim_ai_notification_delivery(
    '00000000-0000-0000-0000-000000000811', 'N-AI-NUDGE', date '2026-12-11', 72, 2,
    '2026-12-11-v1',
    (SELECT event_id FROM ai_test_initial_consent_event)
  )),
  false,
  'an old request cannot claim a push after withdrawal and re-consent'
);
SELECT is(
  public.persist_ai_content(
    '00000000-0000-0000-0000-000000000811', '2026-12-11-v1', 'chat_turn',
    jsonb_build_object('session_id','00000000-0000-0000-0000-000000000831','user_content','stale request','assistant_content','stale response',
      'expected_consent_event_id',(SELECT event_id FROM ai_test_initial_consent_event))
  ),
  false,
  'an old request cannot persist after withdrawal and re-consent'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'public.ai_notification_deliveries', 'SELECT'),
  'authenticated users cannot read the service-only push ledger'
);
SELECT * FROM finish();
ROLLBACK;
