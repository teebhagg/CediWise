begin;

select plan(94);

select ok(
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subscription_contract_prices' and policyname = 'subscription_contract_prices_service_role'),
  'contract price rows have an explicit service-role policy'
);
select ok(
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subscription_credit_upgrade_intents' and policyname = 'subscription_credit_upgrade_intents_service_role'),
  'credit upgrade intent rows have an explicit service-role policy'
);
select ok(has_table_privilege('service_role', 'public.subscription_contract_prices', 'SELECT,INSERT,UPDATE'), 'service_role can manage contract prices');
select ok(not has_table_privilege('authenticated', 'public.subscription_contract_prices', 'SELECT'), 'authenticated cannot read contract prices');
select ok(not has_table_privilege('anon', 'public.subscription_contract_prices', 'SELECT'), 'anon cannot read contract prices');
select ok(has_table_privilege('service_role', 'public.subscription_credit_upgrade_intents', 'SELECT,INSERT,UPDATE'), 'service_role can manage credit intents');
select ok(not has_table_privilege('authenticated', 'public.subscription_credit_upgrade_intents', 'SELECT'), 'authenticated cannot read credit intents');
select ok(not has_table_privilege('anon', 'public.subscription_credit_upgrade_intents', 'SELECT'), 'anon cannot read credit intents');

select ok(
  has_function_privilege('service_role', 'public.apply_paystack_subscription_charge(text,uuid,jsonb,jsonb)', 'EXECUTE'),
  'service_role can apply Paystack subscription charges'
);
select ok(
  not has_function_privilege('anon', 'public.apply_paystack_subscription_charge(text,uuid,jsonb,jsonb)', 'EXECUTE'),
  'anon cannot apply Paystack subscription charges'
);
select ok(
  not has_function_privilege('authenticated', 'public.apply_paystack_subscription_charge(text,uuid,jsonb,jsonb)', 'EXECUTE'),
  'authenticated cannot apply Paystack subscription charges'
);
select ok(
  not exists (
    select 1
    from pg_proc p,
      lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    where p.oid = 'public.apply_paystack_subscription_charge(text,uuid,jsonb,jsonb)'::regprocedure
      and acl.grantee = 0
      and acl.privilege_type = 'EXECUTE'
  ),
  'PUBLIC cannot apply Paystack subscription charges'
);
select ok(
  has_function_privilege('service_role', 'public.apply_paystack_subscription_charge_guarded(text,uuid,jsonb,jsonb)', 'EXECUTE'),
  'service_role can apply charges through the release-serialized wrapper'
);
select ok(
  not has_function_privilege('authenticated', 'public.apply_paystack_subscription_charge_guarded(text,uuid,jsonb,jsonb)', 'EXECUTE'),
  'authenticated cannot invoke the release-serialized charge wrapper'
);

insert into auth.users (id, aud, role, email, encrypted_password)
values
  ('00000000-0000-0000-0000-000000009901', 'authenticated', 'authenticated', 'paystack-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009902', 'authenticated', 'authenticated', 'paystack-b@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009903', 'authenticated', 'authenticated', 'paystack-c@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009904', 'authenticated', 'authenticated', 'paystack-d@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009905', 'authenticated', 'authenticated', 'paystack-e@example.invalid', '');

select ok(
  has_table_privilege('service_role', 'public.paystack_checkout_intents', 'SELECT,INSERT,UPDATE'),
  'service_role can manage server-issued checkout intents'
);
select ok(
  not has_table_privilege('authenticated', 'public.paystack_checkout_intents', 'SELECT'),
  'authenticated cannot read checkout intents'
);
select ok(
  not has_table_privilege('anon', 'public.paystack_checkout_intents', 'SELECT'),
  'anon cannot read checkout intents'
);
select ok(
  has_table_privilege('service_role', 'public.paystack_charge_reconciliation', 'SELECT,INSERT,UPDATE'),
  'service_role can manage paid-charge reconciliation records'
);
select ok(
  not has_table_privilege('authenticated', 'public.paystack_charge_reconciliation', 'SELECT'),
  'authenticated cannot read paid-charge reconciliation records'
);
insert into public.paystack_checkout_intents (
  reference, user_id, plan_key, intent_kind, amount_pesewas, currency, expires_at
) values (
  'paystack-standard-9901', '00000000-0000-0000-0000-000000009901',
  'budget_monthly', 'immediate_full', 1500, 'GHS', now() + interval '1 day'
);
insert into public.paystack_charge_reconciliation (
  reference, user_id, plan_key, intent_kind, amount_pesewas, reason
) values (
  'paystack-standard-9901', '00000000-0000-0000-0000-000000009901',
  'budget_monthly', 'immediate_full', 1500, 'atomic retry pending'
);

set local role service_role;
insert into public.paystack_checkout_intents (
  reference, user_id, plan_key, intent_kind, amount_pesewas, currency,
  billing_cycle, pending_billing_cycle_after, contract_price_pesewas,
  pending_contract_plan_key, pending_contract_price_pesewas, expires_at
) values (
  'paystack-proration-9902', '00000000-0000-0000-0000-000000009902', 'sme_monthly', 'immediate_proration', 500, 'GHS',
  'monthly', 'quarterly', 2900, 'sme_quarterly', 7500, now() + interval '1 day'
);
select is(
  public.apply_paystack_subscription_charge(
    'paystack-standard-9901',
    '00000000-0000-0000-0000-000000009901',
    '{
      "plan":"budget","status":"active","current_period_start":"2026-12-01T00:00:00Z",
      "current_period_end":"2027-01-01T00:00:00Z","next_billing_date":"2027-01-01T00:00:00Z",
      "cancel_at_period_end":false,"billing_cycle":"monthly","updated_at":"2026-12-01T00:00:00Z",
      "payment_preference":"momo","momo_phone":"0240000000","momo_provider":"mtn"
    }'::jsonb
  ),
  'applied',
  'standard successful charge applies'
);
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009901'),
  'budget',
  'standard charge upserts the plan'
);
select is(
  (select current_period_start from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009901'),
  '2026-12-01T00:00:00Z'::timestamptz,
  'standard charge stores the server period start'
);
select is(
  (select current_period_end from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009901'),
  '2027-01-01T00:00:00Z'::timestamptz,
  'standard charge stores the server period end'
);
select is(
  (select count(*)::integer from public.paystack_applied_charges where reference = 'paystack-standard-9901'),
  1,
  'standard reference is claimed exactly once'
);
select ok(
  (select consumed_at is not null from public.paystack_checkout_intents where reference = 'paystack-standard-9901'),
  'successful atomic apply consumes its checkout intent'
);
select is(
  (select status from public.paystack_charge_reconciliation where reference = 'paystack-standard-9901'),
  'resolved',
  'successful retry resolves its durable reconciliation record'
);

select is(
  public.apply_paystack_subscription_charge(
    'paystack-standard-9901',
    '00000000-0000-0000-0000-000000009901',
    '{"plan":"sme","status":"active","billing_cycle":"quarterly","updated_at":"2026-12-02T00:00:00Z"}'::jsonb
  ),
  'duplicate',
  'a replay or concurrent contender loses the unique-reference claim'
);
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009901'),
  'budget',
  'duplicate reference cannot mutate the subscription'
);
select is(
  public.apply_paystack_subscription_charge(
    'paystack-concurrent-stale-9901',
    '00000000-0000-0000-0000-000000009901',
    '{"plan":"sme","status":"active","billing_cycle":"monthly","updated_at":"2026-12-02T00:00:00Z"}'::jsonb,
    '{"updated_at":"2026-11-30T00:00:00Z","plan":"budget","status":"active","current_period_start":"2026-12-01T00:00:00Z","current_period_end":"2027-01-01T00:00:00Z","billing_cycle":"monthly","pending_billing_cycle":null,"trial_ends_at":null,"grace_period_end":null,"cancel_at_period_end":false}'::jsonb
  ),
  'stale',
  'a concurrent contender with the old snapshot is rejected before claiming its reference'
);
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009901'),
  'budget',
  'stale concurrent snapshot does not overwrite the current plan'
);
select is(
  (select count(*)::integer from public.paystack_applied_charges where reference = 'paystack-concurrent-stale-9901'),
  0,
  'stale concurrent snapshot does not claim its reference'
);

select is(
  public.apply_paystack_subscription_charge(
    'paystack-proration-9902',
    '00000000-0000-0000-0000-000000009902',
    '{
      "plan":"sme","status":"active","current_period_start":"2026-12-01T00:00:00Z",
      "current_period_end":"2027-01-01T00:00:00Z","next_billing_date":"2027-01-01T00:00:00Z",
      "cancel_at_period_end":false,"billing_cycle":"monthly","pending_billing_cycle":"quarterly",
      "updated_at":"2026-12-15T00:00:00Z","payment_preference":"card",
      "contract_price_evidence":{"plan_key":"sme_monthly","amount_pesewas":2900,"reference_amount_pesewas":500,
        "currency":"GHS","reference":"paystack-proration-9902","pending_plan_key":"sme_quarterly",
        "pending_amount_pesewas":7500,"pending_reference":"paystack-proration-9902",
        "pending_reference_amount_pesewas":500,"pending_effective_at":"2027-01-01T00:00:00Z"}
    }'::jsonb
  ),
  'applied',
  'validated prorated upgrade applies'
);
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009902'),
  'sme',
  'proration updates the tier'
);
select is(
  (select pending_billing_cycle from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009902'),
  'quarterly',
  'proration retains the requested next cadence'
);
select is(
  (select payment_preference from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009902'),
  'card',
  'proration writes the verified payment preference'
);
select is((select amount_pesewas from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009902'), 2900, 'proration stores its SME renewal amount');
select is((select last_reference_amount_pesewas from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009902'), 500, 'proration preserves the smaller actual charge as backing evidence');
select is((select pending_reference_amount_pesewas from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009902'), 500, 'pending cadence retains the same actual backing charge');

insert into public.subscriptions (
  user_id, plan, status, current_period_start, current_period_end, next_billing_date,
  billing_cycle, payment_preference, updated_at
) values (
  '00000000-0000-0000-0000-000000009904', 'budget', 'active',
  '2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z',
  'monthly', 'card', '2026-12-15T00:00:00Z'
);
insert into public.paystack_applied_charges (reference, user_id)
values ('paystack-proration-base-9904', '00000000-0000-0000-0000-000000009904');
insert into public.subscription_contract_prices (
  user_id, plan_key, amount_pesewas, last_reference, last_reference_amount_pesewas
) values (
  '00000000-0000-0000-0000-000000009904', 'budget_monthly', 1500,
  'paystack-proration-base-9904', 1500
);
insert into public.paystack_checkout_intents (
  reference, user_id, plan_key, intent_kind, amount_pesewas, currency,
  quoted_period_start, quoted_period_end, billing_cycle, pending_billing_cycle_after, expires_at
) values (
  'paystack-proration-legacy-9904', '00000000-0000-0000-0000-000000009904',
  'sme_monthly', 'immediate_proration', 500, 'GHS',
  '2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z', 'monthly', 'quarterly', now() + interval '1 day'
);
set local role service_role;
select is(
  public.apply_paystack_subscription_charge(
    'paystack-proration-legacy-9904',
    '00000000-0000-0000-0000-000000009904',
    '{
      "plan":"sme","status":"active","current_period_start":"2026-12-01T00:00:00Z",
      "current_period_end":"2027-01-01T00:00:00Z","next_billing_date":"2027-01-01T00:00:00Z",
      "cancel_at_period_end":false,"billing_cycle":"monthly","pending_billing_cycle":"quarterly",
      "updated_at":"2026-12-16T00:00:00Z","payment_preference":"card"
    }'::jsonb,
    (select jsonb_build_object(
      'updated_at',updated_at,'plan',plan,'status',status,'current_period_start',current_period_start,
      'current_period_end',current_period_end,'billing_cycle',billing_cycle,'pending_billing_cycle',pending_billing_cycle,
      'trial_ends_at',trial_ends_at,'grace_period_end',grace_period_end,'cancel_at_period_end',cancel_at_period_end
    ) from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009904')
  ),
  'applied',
  'legacy paid proration without renewal-price evidence still applies the verified upgrade'
);
select is((select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009904'), 'sme', 'legacy proration activates its verified SME tier');
select is((select pending_billing_cycle from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009904'), 'quarterly', 'legacy proration retains the scheduled cadence');
select is((select count(*)::integer from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009904'), 0, 'legacy proration clears the old tier contract without inventing an SME renewal price');
reset role;

select is(
  public.apply_paystack_subscription_charge(
    'paystack-proration-9902',
    '00000000-0000-0000-0000-000000009902',
    '{"plan":"budget","status":"active","billing_cycle":"monthly","updated_at":"2026-12-16T00:00:00Z"}'::jsonb
  ),
  'duplicate',
  'a replay or concurrent contender cannot reapply the prorated reference'
);
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009902'),
  'sme',
  'duplicate prorated reference cannot change the upgraded tier'
);
select throws_ok(
  $$select public.apply_paystack_subscription_charge(
    null,
    '00000000-0000-0000-0000-000000009902',
    '{"plan":"budget","status":"active","billing_cycle":"monthly","updated_at":"2026-12-16T00:00:00Z"}'::jsonb
  )$$,
  '22023',
  'Paystack reference is required',
  'charge application rejects a missing reference'
);
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009902'),
  'sme',
  'missing-reference rejection does not mutate subscription'
);
select is(
  (select count(*)::integer from public.paystack_applied_charges where user_id = '00000000-0000-0000-0000-000000009902'),
  1,
  'missing-reference rejection creates no applied-charge claim'
);
select throws_ok(
  $$select public.apply_paystack_subscription_charge(
    '   ',
    '00000000-0000-0000-0000-000000009902',
    '{"plan":"budget","status":"active","billing_cycle":"monthly","updated_at":"2026-12-16T00:00:00Z"}'::jsonb
  )$$,
  '22023',
  'Paystack reference is required',
  'charge application rejects a blank reference'
);
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009902'),
  'sme',
  'blank-reference rejection does not mutate subscription'
);

reset role;
create function public.fail_paystack_charge_test_write()
returns trigger language plpgsql as $$
begin
  if new.user_id = '00000000-0000-0000-0000-000000009901'::uuid
    and new.plan = 'sme' then
    raise exception 'injected subscription write failure';
  end if;
  return new;
end;
$$;
create trigger fail_paystack_charge_test_write
before insert or update on public.subscriptions
for each row execute function public.fail_paystack_charge_test_write();

set local role service_role;
select throws_ok(
  $$select public.apply_paystack_subscription_charge(
    'paystack-rollback-9901',
    '00000000-0000-0000-0000-000000009901',
    '{"plan":"sme","status":"active","billing_cycle":"monthly","updated_at":"2026-12-03T00:00:00Z"}'::jsonb,
    '{"updated_at":"2026-12-01T00:00:00Z","plan":"budget","status":"active","current_period_start":"2026-12-01T00:00:00Z","current_period_end":"2027-01-01T00:00:00Z","billing_cycle":"monthly","pending_billing_cycle":null,"trial_ends_at":null,"grace_period_end":null,"cancel_at_period_end":false}'::jsonb
  )$$,
  'P0001',
  'injected subscription write failure',
  'subscription write failure aborts the atomic charge function'
);
reset role;
drop trigger fail_paystack_charge_test_write on public.subscriptions;
drop function public.fail_paystack_charge_test_write();

select is(
  (select count(*)::integer from public.paystack_applied_charges where reference = 'paystack-rollback-9901'),
  0,
  'failed subscription write rolls back the reference claim'
);
set local role service_role;
select is(
  public.apply_paystack_subscription_charge(
    'paystack-rollback-9901',
    '00000000-0000-0000-0000-000000009901',
    '{"plan":"sme","status":"active","billing_cycle":"monthly","updated_at":"2026-12-04T00:00:00Z"}'::jsonb,
    '{"updated_at":"2026-12-01T00:00:00Z","plan":"budget","status":"active","current_period_start":"2026-12-01T00:00:00Z","current_period_end":"2027-01-01T00:00:00Z","billing_cycle":"monthly","pending_billing_cycle":null,"trial_ends_at":null,"grace_period_end":null,"cancel_at_period_end":false}'::jsonb
  ),
  'applied',
  'the rolled-back reference can be retried'
);
reset role;

insert into public.subscription_trial_payment_reviews (
  user_id, trial_ends_at, pending_tier, billing_cycle, reason
) values (
  '00000000-0000-0000-0000-000000009902', '2027-01-01T00:00:00Z', 'budget', 'monthly',
  'missing_or_non_contiguous_payment_evidence'
);
set local role service_role;
select is(
  public.apply_paystack_subscription_charge(
    'paystack-trial-evidence-9902',
    '00000000-0000-0000-0000-000000009902',
    '{"plan":"sme","status":"trial","pending_tier":"budget","trial_ends_at":"2027-01-01T00:00:00Z","pending_tier_start_date":"2027-01-01T00:00:00Z","current_period_start":"2027-01-01T00:00:00Z","current_period_end":"2027-02-01T00:00:00Z","billing_cycle":"monthly","updated_at":"2026-12-01T00:00:00Z","payment_preference":"card","paid_period_evidence":{"plan_key":"budget_monthly","billing_cycle":"monthly","period_start":"2027-01-01T00:00:00Z","period_end":"2027-02-01T00:00:00Z","amount_pesewas":1900,"currency":"GHS","source":"checkout_intent"},"recurring_binding":{"subscription_code":"SUB_atomic9902"}}'::jsonb,
    '{"updated_at":"2026-12-15T00:00:00Z","plan":"sme","status":"active","current_period_start":"2026-12-01T00:00:00Z","current_period_end":"2027-01-01T00:00:00Z","billing_cycle":"monthly","pending_billing_cycle":"quarterly","trial_ends_at":null,"grace_period_end":null,"cancel_at_period_end":false}'::jsonb
  ),
  'applied',
  'trial checkout and paid-period evidence apply together'
);
select is(
  (select count(*)::integer from public.subscription_paid_periods where reference = 'paystack-trial-evidence-9902'),
  1,
  'applied trial reference owns one verified paid period'
);
select is(
  (select amount_pesewas from public.subscription_paid_periods where reference = 'paystack-trial-evidence-9902'),
  1900,
  'verified amount is persisted with paid-period evidence'
);
select is(
  (select amount_pesewas from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009902' and plan_key = 'budget_monthly'),
  1900,
  'contract price is advanced atomically with applied payment'
);
select is(
  (select count(*)::integer from public.paystack_recurring_bindings where subscription_code = 'SUB_atomic9902' and user_id = '00000000-0000-0000-0000-000000009902' and initial_reference = 'paystack-trial-evidence-9902'),
  1,
  'initial recurring binding commits with its applied checkout'
);
select is(
  (select status from public.subscription_trial_payment_reviews where user_id = '00000000-0000-0000-0000-000000009902'),
  'resolved',
  'verified applied payment clears its durable trial review'
);
select is(
  public.apply_paystack_subscription_charge(
    'paystack-trial-evidence-stale-9902',
    '00000000-0000-0000-0000-000000009902',
    '{"plan":"sme","status":"active","current_period_start":"2027-01-01T00:00:00Z","current_period_end":"2027-02-01T00:00:00Z","billing_cycle":"monthly","updated_at":"2026-12-02T00:00:00Z","payment_preference":"card","paid_period_evidence":{"plan_key":"budget_monthly","billing_cycle":"monthly","period_start":"2027-01-01T00:00:00Z","period_end":"2027-02-01T00:00:00Z","amount_pesewas":1900,"currency":"GHS","source":"checkout_intent"},"recurring_binding":{"subscription_code":"SUB_stale9902"}}'::jsonb,
    null
  ),
  'stale',
  'stale payment retry does not claim its paid-period evidence'
);
select is(
  (select count(*)::integer from public.subscription_paid_periods where reference = 'paystack-trial-evidence-stale-9902'),
  0,
  'stale reference cannot grant trial payment evidence'
);
select is(
  (select count(*)::integer from public.paystack_recurring_bindings where subscription_code = 'SUB_stale9902'),
  0,
  'stale checkout cannot bind a recurring subscription code'
);
reset role;

set local role service_role;
select is(
  public.reserve_subscription_checkout(
    '00000000-0000-0000-0000-000000009901', 'reservation-card-9901', 'card', 'budget_monthly', now() + interval '5 minutes'
  ),
  'reserved',
  'first checkout channel acquires the per-user reservation'
);
select is(
  public.reserve_subscription_checkout(
    '00000000-0000-0000-0000-000000009901', 'reservation-momo-9901', 'momo', 'budget_monthly', now() + interval '30 minutes'
  ),
  'checkout_already_pending',
  'cross-channel checkout cannot reserve while a card quote is active'
);
select is(
  public.release_subscription_checkout('00000000-0000-0000-0000-000000009901', 'reservation-card-9901'),
  true,
  'failed checkout can release its matching reservation'
);
select is(
  public.reserve_subscription_checkout(
    '00000000-0000-0000-0000-000000009901', 'reservation-momo-9901', 'momo', 'budget_monthly', now() + interval '30 minutes'
  ),
  'reserved',
  'another channel can reserve after the prior checkout is released'
);
reset role;

update public.subscription_checkout_reservations
set status = 'released', updated_at = now()
where user_id = '00000000-0000-0000-0000-000000009901';
select ok(has_function_privilege('service_role', 'public.apply_subscription_credit_upgrade(uuid,uuid)', 'EXECUTE'), 'service_role can apply confirmed credit upgrades');
select ok(not has_function_privilege('authenticated', 'public.apply_subscription_credit_upgrade(uuid,uuid)', 'EXECUTE'), 'authenticated cannot apply credit upgrades directly');
select ok(not has_function_privilege('anon', 'public.apply_subscription_credit_upgrade(uuid,uuid)', 'EXECUTE'), 'anon cannot apply credit upgrades');
set local role service_role;
select is(public.apply_paystack_subscription_charge(
  'paystack-credit-source-9903', '00000000-0000-0000-0000-000000009903',
  jsonb_build_object(
    'plan','budget','status','active','billing_cycle','monthly','updated_at',now()::text,
    'current_period_start',(now() - interval '10 days')::text,
    'current_period_end',(now() + interval '20 days')::text,
    'next_billing_date',(now() + interval '20 days')::text,
    'payment_preference','momo','cancel_at_period_end',false,
    'paid_period_evidence',jsonb_build_object('plan_key','budget_monthly','billing_cycle','monthly',
      'period_start',(now() - interval '10 days')::text,'period_end',(now() + interval '20 days')::text,
      'amount_pesewas',3900,'currency','GHS','source','momo_attempt')
  ), null
), 'applied', 'isolated credit fixture creates one verified Budget period');
reset role;
insert into public.subscription_credit_upgrade_intents (
  id, user_id, from_plan_key, target_plan_key, current_billing_cycle, target_billing_cycle,
  original_paid_reference, verified_paid_amount_pesewas, target_current_amount_pesewas,
  target_next_amount_pesewas, subscription_snapshot, period_start, period_end, expires_at
) values (
  '00000000-0000-0000-0000-000000009904', '00000000-0000-0000-0000-000000009903',
  'budget_monthly', 'sme_yearly', 'monthly', 'yearly', 'paystack-credit-source-9903', 3900, 2900, 29000,
  (select jsonb_build_object('updated_at',updated_at,'plan',plan,'status',status,
    'current_period_start',current_period_start,'current_period_end',current_period_end,
    'billing_cycle',billing_cycle,'pending_billing_cycle',pending_billing_cycle,
    'trial_ends_at',trial_ends_at,'grace_period_end',grace_period_end,'cancel_at_period_end',cancel_at_period_end)
   from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'),
  now() - interval '10 days', now() + interval '20 days', now() + interval '5 minutes'
);
set local role service_role;
select is(public.apply_subscription_credit_upgrade('00000000-0000-0000-0000-000000009903', '00000000-0000-0000-0000-000000009904'), 'applied', 'confirmed credit upgrade applies once');
select is((select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'), 'sme', 'credit upgrade activates SME');
select is((select current_period_start from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'), (now() - interval '10 days')::timestamptz, 'credit upgrade preserves paid period start');
select is((select current_period_end from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'), (now() + interval '20 days')::timestamptz, 'credit upgrade preserves paid period end');
select is((select pending_billing_cycle from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'), 'yearly', 'credit upgrade schedules annual cadence after the current period');
select is((select count(*)::integer from public.paystack_applied_charges where user_id = '00000000-0000-0000-0000-000000009903'), 1, 'credit upgrade creates no synthetic payment reference');
select is((select amount_pesewas from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009903'), 2900, 'credit upgrade records SME contract price');
select is((select count(*)::integer from public.subscription_payment_events where reference = 'paystack-credit-source-9903'), 0, 'credit upgrade creates no synthetic payment event');
select ok((select applied_at is not null from public.subscription_credit_upgrade_intents where id = '00000000-0000-0000-0000-000000009904'), 'credit upgrade intent records application');
select is(public.apply_subscription_credit_upgrade('00000000-0000-0000-0000-000000009903', '00000000-0000-0000-0000-000000009904'), 'duplicate', 'credit upgrade confirmation is idempotent');
insert into public.subscription_payment_events (
  provider_event_key, user_id, reference, event_type, provider_status, amount_pesewas, currency
) values (
  'credit-upgrade-conflict-9903', '00000000-0000-0000-0000-000000009903', 'paystack-credit-source-9903',
  'charge.success', 'failed', 3900, 'USD'
);
select is(public.schedule_subscription_cadence(
  '00000000-0000-0000-0000-000000009903',
  (select updated_at from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'),
  'sme_monthly', 2900, 'paystack-credit-source-9903', 'sme_quarterly', 7500
), 'payment_requires_reconciliation', 'contradictory transaction event blocks cadence scheduling');
delete from public.subscription_payment_events where provider_event_key = 'credit-upgrade-conflict-9903';
select is(public.schedule_subscription_cadence(
  '00000000-0000-0000-0000-000000009903',
  (select updated_at from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'),
  'sme_monthly', 2900, 'paystack-credit-source-9903', 'sme_quarterly', 7500
), 'scheduled', 'cadence change accepts confirmed credit contract and its distinct backing payment amount');
select is((select pending_billing_cycle from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'), 'quarterly', 'cadence change records its requested future cycle');
select is((select pending_amount_pesewas from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009903'), 7500, 'cadence change locks the quoted future renewal price');
select is(public.schedule_subscription_cadence(
  '00000000-0000-0000-0000-000000009903',
  (select updated_at from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'),
  'sme_monthly', 2900, 'paystack-credit-source-9903', 'sme_yearly', 29000
), 'scheduled', 'subscriber can confirm the annual price from the same verified credit contract');
select is(public.apply_paystack_subscription_charge(
  'paystack-annual-renewal-9903', '00000000-0000-0000-0000-000000009903',
  jsonb_build_object(
    'plan','sme','status','active','billing_cycle','yearly','pending_billing_cycle',null,
    'current_period_start',(now() + interval '20 days')::text,
    'current_period_end',(now() + interval '385 days')::text,
    'next_billing_date',(now() + interval '385 days')::text,
    'updated_at',now()::text,'payment_preference','momo','cancel_at_period_end',false,
    'paid_period_evidence',jsonb_build_object('plan_key','sme_yearly','billing_cycle','yearly',
      'period_start',(now() + interval '20 days')::text,'period_end',(now() + interval '385 days')::text,
      'amount_pesewas',29000,'currency','GHS','source','momo_attempt')
  ),
  (select jsonb_build_object('updated_at',updated_at,'plan',plan,'status',status,
    'current_period_start',current_period_start,'current_period_end',current_period_end,
    'billing_cycle',billing_cycle,'pending_billing_cycle',pending_billing_cycle,
    'trial_ends_at',trial_ends_at,'grace_period_end',grace_period_end,'cancel_at_period_end',cancel_at_period_end)
   from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903')
), 'applied', 'annual renewal activates after the confirmed cadence period');
select is((select billing_cycle from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'), 'yearly', 'annual charge activates the yearly subscription cadence');
select is((select pending_billing_cycle from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009903'), null, 'annual activation clears the consumed pending cadence');
select is((select amount_pesewas from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009903'), 29000, 'annual activation sets the current contracted renewal amount');
select is((select pending_plan_key from public.subscription_contract_prices where user_id = '00000000-0000-0000-0000-000000009903'), null, 'annual activation clears the pending contract amount');
reset role;

insert into public.paystack_checkout_intents (
  reference, user_id, plan_key, intent_kind, amount_pesewas, currency, expires_at, released_at
) values (
  'paystack-released-9905', '00000000-0000-0000-0000-000000009905',
  'budget_monthly', 'immediate_full', 1900, 'GHS', now() + interval '1 day', now()
);
select is(
  public.apply_paystack_subscription_charge_guarded(
    'paystack-released-9905', '00000000-0000-0000-0000-000000009905', '{}'::jsonb, null
  ),
  'released',
  'released checkout cannot enter the atomic charge application'
);
select ok(
  not exists (select 1 from public.paystack_applied_charges where reference = 'paystack-released-9905'),
  'released payment reference is not marked applied'
);
select ok(
  not exists (select 1 from public.subscriptions where user_id = '00000000-0000-0000-0000-000000009905'),
  'released payment does not change subscription state'
);
select is(
  public.apply_paystack_subscription_charge_guarded(
    'paystack-released-9905', '00000000-0000-0000-0000-000000009903', '{}'::jsonb, null
  ),
  'stale',
  'released checkout wrapper remains owner scoped'
);

update public.subscriptions
set status = 'trial', pending_tier = 'budget'
where user_id = '00000000-0000-0000-0000-000000009901';
set local role service_role;
select is(
  public.reserve_subscription_checkout(
    '00000000-0000-0000-0000-000000009901', 'reservation-trial-blocked-9901', 'card', 'budget_monthly', now() + interval '5 minutes'
  ),
  'trial_payment_already_scheduled',
  'reservation checks pending trial payment under the same account lock'
);
reset role;

select * from finish();
rollback;
