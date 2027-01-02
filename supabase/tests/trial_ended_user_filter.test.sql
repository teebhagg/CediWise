BEGIN;
SELECT plan(4);

INSERT INTO auth.users (id, aud, role, email, encrypted_password, created_at)
SELECT md5('trial-filter-' || who)::uuid, 'authenticated', 'authenticated', 'trial-filter-' || who || '@example.invalid', '', now()
FROM unnest(ARRAY['marked', 'overdue', 'running', 'lapsed', 'paying', 'nothing']) AS who;

-- A signup trigger may already have added a subscription.
DELETE FROM public.subscriptions WHERE user_id IN (SELECT id FROM auth.users WHERE email LIKE 'trial-filter-%');
INSERT INTO public.subscriptions (user_id, plan, status, trial_ends_at) VALUES
  (md5('trial-filter-marked')::uuid, 'free', 'expired', now() - interval '3 days'),
  (md5('trial-filter-overdue')::uuid, 'sme', 'trial', now() - interval '1 hour'),
  (md5('trial-filter-running')::uuid, 'sme', 'trial', now() + interval '3 days'),
  (md5('trial-filter-lapsed')::uuid, 'free', 'expired', now() - interval '90 days'),
  (md5('trial-filter-paying')::uuid, 'budget', 'active', now() - interval '90 days');
INSERT INTO public.subscription_paid_periods (reference, user_id, plan_key, billing_cycle, period_start, period_end, source)
VALUES ('trial-filter-ref', md5('trial-filter-lapsed')::uuid, 'budget_monthly', 'monthly', now() - interval '90 days', now() - interval '60 days', 'checkout_intent');

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

SELECT results_eq(
  $$SELECT row->>'email' FROM jsonb_array_elements(public.admin_list_users_page(20, NULL, NULL, 'next',
    '{"search":"trial-filter-","subscriptionStatus":"trial_ended"}'::jsonb)->'users') AS row ORDER BY 1$$,
  $$VALUES ('trial-filter-marked@example.invalid'), ('trial-filter-overdue@example.invalid')$$,
  'finds ended trials that were never paid for, whether or not the nightly job has marked them');
SELECT is((public.admin_list_users_page(20, NULL, NULL, 'next', '{"search":"trial-filter-","subscriptionStatus":"expired"}'::jsonb)->>'total')::integer, 2, 'the expired filter is unchanged');
SELECT is((public.admin_list_users_page(20, NULL, NULL, 'next', '{"search":"trial-filter-"}'::jsonb)->>'total')::integer, 6, 'no status filter still returns everyone');
SELECT throws_ok($$SELECT public.admin_list_users_page(20, NULL, NULL, 'next', '{"subscriptionStatus":"bogus"}'::jsonb)$$, '22023', NULL, 'an unknown status is still rejected');

SELECT * FROM finish();
ROLLBACK;
