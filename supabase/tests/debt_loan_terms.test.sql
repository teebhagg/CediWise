begin;

select plan(18);

select has_column('public', 'debts', 'loan_type', 'loan type is persisted');
select has_column('public', 'debts', 'interest_rate_period', 'rate quote period is persisted');
select has_column('public', 'debts', 'quoted_total_repayable', 'contract total is persisted');
select has_column('public', 'debts', 'term_count', 'contract term count is persisted');
select has_column('public', 'debts', 'term_unit', 'contract term unit is persisted');
select has_column('public', 'debts', 'repayment_frequency', 'repayment frequency is persisted');
select has_column('public', 'debts', 'scheduled_payment_amount', 'per-installment amount is persisted');
select has_column('public', 'debts', 'next_payment_date', 'next due date is persisted');
select has_column('public', 'debts', 'prepayment_treatment', 'prepayment treatment is persisted');

insert into auth.users (id, aud, role, email, encrypted_password)
values ('00000000-0000-0000-0000-000000000901', 'authenticated', 'authenticated', 'debt-terms@example.invalid', '');

insert into public.debts (id, user_id, name, total_amount, remaining_amount, monthly_payment)
values ('00000000-0000-0000-0000-000000000911', '00000000-0000-0000-0000-000000000901', 'Legacy style', 1000, 800, 80);

select is(
  (select loan_type from public.debts where id = '00000000-0000-0000-0000-000000000911'),
  'unspecified',
  'legacy-shaped inserts remain unspecified'
);
select is(
  (select interest_rate_period from public.debts where id = '00000000-0000-0000-0000-000000000911'),
  'unknown',
  'legacy-shaped inserts do not infer rate periods'
);
select is(
  (select repayment_frequency from public.debts where id = '00000000-0000-0000-0000-000000000911'),
  'monthly',
  'the compatibility schedule defaults to monthly'
);
select is(
  (select prepayment_treatment from public.debts where id = '00000000-0000-0000-0000-000000000911'),
  'unknown',
  'prepayment treatment defaults to unknown'
);
select is(
  (select coalesce(scheduled_payment_amount, monthly_payment) from public.debts where id = '00000000-0000-0000-0000-000000000911'),
  80::numeric,
  'legacy clients retain their monthly installment amount'
);

select throws_ok(
  $$insert into public.debts (user_id, name, total_amount, remaining_amount, monthly_payment, term_count)
    values ('00000000-0000-0000-0000-000000000901', 'Incomplete term', 100, 100, 10, 12)$$,
  '23514', null, 'term count and unit must be supplied together'
);
select throws_ok(
  $$insert into public.debts (user_id, name, total_amount, remaining_amount, monthly_payment, loan_type)
    values ('00000000-0000-0000-0000-000000000901', 'Invalid type', 100, 100, 10, 'apr')$$,
  '23514', null, 'loan type must use the supported vocabulary'
);

insert into public.debts (
  id, user_id, name, total_amount, remaining_amount, monthly_payment,
  loan_type, interest_rate_period, quoted_total_repayable, term_count,
  term_unit, repayment_frequency, scheduled_payment_amount,
  next_payment_date, prepayment_treatment
) values (
  '00000000-0000-0000-0000-000000000912',
  '00000000-0000-0000-0000-000000000901',
  'Weekly fixed total', 1200, 900, 0,
  'fixed_total', 'unknown', 1500, 12, 'weeks',
  'weekly', 75, '2026-12-05', 'unknown'
);
select is(
  (select repayment_frequency || ':' || scheduled_payment_amount::text || ':' || monthly_payment::text
   from public.debts where id = '00000000-0000-0000-0000-000000000912'),
  'weekly:75:0',
  'non-monthly terms store per-installment amount and disable monthly payment calculations'
);
select is(
  (select next_payment_date::text from public.debts where id = '00000000-0000-0000-0000-000000000912'),
  '2026-12-05',
  'next due date is preserved as a calendar date'
);

select * from finish();
rollback;
