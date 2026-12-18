begin;

select plan(47);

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

insert into auth.users (id, aud, role, email, encrypted_password)
values
  ('00000000-0000-0000-0000-000000009901', 'authenticated', 'authenticated', 'paystack-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000009902', 'authenticated', 'authenticated', 'paystack-b@example.invalid', '');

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
      "updated_at":"2026-12-15T00:00:00Z","payment_preference":"card"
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
    '{"plan":"sme","status":"trial","pending_tier":"budget","trial_ends_at":"2027-01-01T00:00:00Z","pending_tier_start_date":"2027-01-01T00:00:00Z","current_period_start":"2027-01-01T00:00:00Z","current_period_end":"2027-02-01T00:00:00Z","billing_cycle":"monthly","updated_at":"2026-12-01T00:00:00Z","payment_preference":"card","paid_period_evidence":{"plan_key":"budget_monthly","billing_cycle":"monthly","period_start":"2027-01-01T00:00:00Z","period_end":"2027-02-01T00:00:00Z","source":"checkout_intent"},"recurring_binding":{"subscription_code":"SUB_atomic9902"}}'::jsonb,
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
    '{"plan":"sme","status":"active","current_period_start":"2027-01-01T00:00:00Z","current_period_end":"2027-02-01T00:00:00Z","billing_cycle":"monthly","updated_at":"2026-12-02T00:00:00Z","payment_preference":"card","paid_period_evidence":{"plan_key":"budget_monthly","billing_cycle":"monthly","period_start":"2027-01-01T00:00:00Z","period_end":"2027-02-01T00:00:00Z","source":"checkout_intent"},"recurring_binding":{"subscription_code":"SUB_stale9902"}}'::jsonb,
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
