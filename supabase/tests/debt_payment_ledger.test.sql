begin;

select plan(22);

insert into auth.users (id, aud, role, email, encrypted_password)
values
  ('00000000-0000-0000-0000-000000000801', 'authenticated', 'authenticated', 'debt-pay-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000802', 'authenticated', 'authenticated', 'debt-pay-b@example.invalid', '');

insert into public.budget_cycles (
  id, user_id, start_date, end_date, payday_day, needs_pct, wants_pct, savings_pct
) values
  ('00000000-0000-0000-0000-000000000811', '00000000-0000-0000-0000-000000000801', '2026-11-01', '2026-11-30', 1, 0.5, 0.3, 0.2),
  ('00000000-0000-0000-0000-000000000812', '00000000-0000-0000-0000-000000000802', '2026-11-01', '2026-11-30', 1, 0.5, 0.3, 0.2);

insert into public.budget_categories (id, user_id, cycle_id, bucket, name)
values ('00000000-0000-0000-0000-000000000821', '00000000-0000-0000-0000-000000000801', '00000000-0000-0000-0000-000000000811', 'needs', 'Debt Payments');

insert into public.debts (id, user_id, name, total_amount, remaining_amount, monthly_payment)
values
  ('00000000-0000-0000-0000-000000000831', '00000000-0000-0000-0000-000000000801', 'Fixture debt', 100, 100, 20),
  ('00000000-0000-0000-0000-000000000832', '00000000-0000-0000-0000-000000000802', 'Other user''s debt', 100, 100, 20);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000801', true);

select ok(
  has_function_privilege('authenticated', 'public.record_debt_payment(uuid,uuid,numeric,uuid,uuid,uuid,timestamptz,numeric)', 'EXECUTE'),
  'authenticated users can record a payment through the RPC'
);

select lives_ok(
  $$select public.record_debt_payment(
    '00000000-0000-0000-0000-000000000841',
    '00000000-0000-0000-0000-000000000831', 20,
    '00000000-0000-0000-0000-000000000851',
    '00000000-0000-0000-0000-000000000811',
    '00000000-0000-0000-0000-000000000821',
    '2026-11-28 10:00:00+00', 12.5
  )$$,
  'payment, debt balance, and budget transaction commit together'
);

select is(
  (select remaining_amount from public.debts where id = '00000000-0000-0000-0000-000000000831'),
  80::numeric,
  'debt balance is reduced once'
);
select is(
  (select count(*)::integer from public.budget_transactions where id = '00000000-0000-0000-0000-000000000851'),
  1,
  'one linked budget transaction exists'
);
select is(
  (select count(*)::integer from public.debt_payments where id = '00000000-0000-0000-0000-000000000841'),
  1,
  'one repayment event exists'
);
select is(
  (select interest_rate_at_payment from public.debt_payments where id = '00000000-0000-0000-0000-000000000841'),
  12.5::numeric,
  'repayment history snapshots the rate entered at the time'
);

select lives_ok(
  $$select public.record_debt_payment(
    '00000000-0000-0000-0000-000000000841',
    '00000000-0000-0000-0000-000000000831', 20,
    '00000000-0000-0000-0000-000000000851',
    '00000000-0000-0000-0000-000000000811',
    '00000000-0000-0000-0000-000000000821',
    '2026-11-28 10:00:00+00', 12.5
  )$$,
  'replaying identical client id is an idempotent no-op'
);
select is(
  (select remaining_amount from public.debts where id = '00000000-0000-0000-0000-000000000831'),
  80::numeric,
  'replay does not reduce the balance twice'
);
select throws_ok(
  $$select public.record_debt_payment(
    '00000000-0000-0000-0000-000000000841',
    '00000000-0000-0000-0000-000000000831', 21,
    '00000000-0000-0000-0000-000000000851',
    '00000000-0000-0000-0000-000000000811',
    '00000000-0000-0000-0000-000000000821',
    '2026-11-28 10:00:00+00', null
  )$$,
  '22023', null, 'a client id cannot be replayed with different details'
);
select throws_ok(
  $$select public.record_debt_payment(
    '00000000-0000-0000-0000-000000000842',
    '00000000-0000-0000-0000-000000000832', 20,
    '00000000-0000-0000-0000-000000000852',
    '00000000-0000-0000-0000-000000000812', null,
    '2026-11-28 10:00:00+00', null
  )$$,
  'P0002', null, 'a user cannot record another account’s debt payment'
);

insert into public.budget_transactions (
  id, user_id, cycle_id, bucket, category_id, amount, note,
  occurred_at, source, debt_id
) values (
  '00000000-0000-0000-0000-000000000854',
  '00000000-0000-0000-0000-000000000801',
  '00000000-0000-0000-0000-000000000811', 'needs',
  '00000000-0000-0000-0000-000000000821', 5, 'Debt Payment',
  '2026-11-20 10:00:00+00', 'manual',
  '00000000-0000-0000-0000-000000000831'
);
select lives_ok(
  $$select public.record_legacy_debt_payment('00000000-0000-0000-0000-000000000854')$$,
  'old queued linked transactions can be added to repayment history'
);
select is(
  (select source from public.debt_payments where id = '00000000-0000-0000-0000-000000000854'),
  'legacy',
  'backfilled history is marked as legacy'
);

reset role;
create function public.fail_debt_payment_test_insert()
returns trigger language plpgsql as $$
begin
  if new.id = '00000000-0000-0000-0000-000000000843'::uuid then
    raise exception 'injected event insert failure';
  end if;
  return new;
end;
$$;
create trigger fail_debt_payment_test_insert
before insert on public.debt_payments
for each row execute function public.fail_debt_payment_test_insert();

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000801', true);
select throws_ok(
  $$select public.record_debt_payment(
    '00000000-0000-0000-0000-000000000843',
    '00000000-0000-0000-0000-000000000831', 10,
    '00000000-0000-0000-0000-000000000853',
    '00000000-0000-0000-0000-000000000811', null,
    '2026-11-28 11:00:00+00', null
  )$$,
  'P0001', 'injected event insert failure', 'injected failure aborts the full payment transaction'
);
select is(
  (select remaining_amount from public.debts where id = '00000000-0000-0000-0000-000000000831'),
  80::numeric,
  'failure leaves the debt balance unchanged'
);
select is(
  (select count(*)::integer from public.budget_transactions where id = '00000000-0000-0000-0000-000000000853'),
  0,
  'failure rolls back the linked budget transaction'
);

select lives_ok(
  $$select public.void_debt_payment(
    '00000000-0000-0000-0000-000000000861',
    '00000000-0000-0000-0000-000000000841'
  )$$,
  'a user can void their own app payment'
);
select is(
  (select remaining_amount from public.debts where id = '00000000-0000-0000-0000-000000000831'),
  100::numeric,
  'void restores the debt balance atomically'
);
select is(
  (select amount from public.budget_transactions where id = '00000000-0000-0000-0000-000000000851'),
  0::numeric,
  'void removes the repayment from budget spending while preserving its row'
);
select ok(
  (select voided_at is not null from public.debt_payments where id = '00000000-0000-0000-0000-000000000841'),
  'void remains visible in repayment history'
);
select lives_ok(
  $$select public.void_debt_payment(
    '00000000-0000-0000-0000-000000000861',
    '00000000-0000-0000-0000-000000000841'
  )$$,
  'replaying the same void request is idempotent'
);
select is(
  (select remaining_amount from public.debts where id = '00000000-0000-0000-0000-000000000831'),
  100::numeric,
  'void replay does not restore the balance twice'
);
select throws_ok(
  $$select public.void_debt_payment(
    '00000000-0000-0000-0000-000000000862',
    '00000000-0000-0000-0000-000000000854'
  )$$,
  '22023', 'Previous payments cannot be voided because their balance details are unknown',
  'legacy payments without balance snapshots cannot be voided'
);

select * from finish();
rollback;
