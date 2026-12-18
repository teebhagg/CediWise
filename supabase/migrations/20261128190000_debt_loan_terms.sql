-- Capture loan terms explicitly without inferring conventions for existing debts.
alter table public.debts
  add column if not exists loan_type text,
  add column if not exists interest_rate_period text,
  add column if not exists quoted_total_repayable numeric,
  add column if not exists term_count integer,
  add column if not exists term_unit text,
  add column if not exists repayment_frequency text,
  add column if not exists scheduled_payment_amount numeric,
  add column if not exists next_payment_date date,
  add column if not exists prepayment_treatment text;

update public.debts
set loan_type = coalesce(loan_type, 'unspecified'),
    interest_rate_period = coalesce(interest_rate_period, 'unknown'),
    repayment_frequency = coalesce(repayment_frequency, 'monthly'),
    scheduled_payment_amount = coalesce(scheduled_payment_amount, monthly_payment),
    prepayment_treatment = coalesce(prepayment_treatment, 'unknown');

alter table public.debts
  alter column loan_type set default 'unspecified',
  alter column interest_rate_period set default 'unknown',
  alter column repayment_frequency set default 'monthly',
  alter column prepayment_treatment set default 'unknown',
  add constraint debts_loan_type_check
    check (loan_type is null or loan_type in ('unspecified', 'reducing_balance', 'flat_rate', 'fixed_total')),
  add constraint debts_interest_rate_period_check
    check (interest_rate_period is null or interest_rate_period in ('monthly', 'annual', 'unknown')),
  add constraint debts_quoted_total_repayable_check
    check (quoted_total_repayable is null or quoted_total_repayable > 0),
  add constraint debts_term_count_check
    check (term_count is null or term_count > 0),
  add constraint debts_term_unit_check
    check (term_unit is null or term_unit in ('days', 'weeks', 'months', 'years', 'unknown')),
  add constraint debts_term_pair_check
    check ((term_count is null) = (term_unit is null)),
  add constraint debts_repayment_frequency_check
    check (repayment_frequency is null or repayment_frequency in ('daily', 'weekly', 'biweekly', 'twice_monthly', 'monthly', 'quarterly', 'other', 'unknown')),
  add constraint debts_scheduled_payment_amount_check
    check (scheduled_payment_amount is null or scheduled_payment_amount >= 0),
  add constraint debts_prepayment_treatment_check
    check (prepayment_treatment is null or prepayment_treatment in ('reduces_cost', 'does_not_reduce_total', 'not_allowed', 'unknown'));

comment on column public.debts.loan_type is
  'User-confirmed loan quote structure. Null/unspecified means terms are not known.';
comment on column public.debts.interest_rate_period is
  'Period attached to the entered numeric interest_rate; does not identify APR or compounding.';
comment on column public.debts.quoted_total_repayable is
  'Original contract total across its full term, including required interest and mandatory charges; not the current balance.';
comment on column public.debts.term_count is
  'User-entered original contract term count; paired with term_unit.';
comment on column public.debts.term_unit is
  'Unit for term_count.';
comment on column public.debts.repayment_frequency is
  'Frequency of scheduled installments. Existing rows are marked monthly to preserve monthly_payment semantics.';
comment on column public.debts.scheduled_payment_amount is
  'Amount due per installment at repayment_frequency; not a monthly equivalent.';
comment on column public.debts.next_payment_date is
  'Optional next contractual installment date.';
comment on column public.debts.prepayment_treatment is
  'User-entered contract treatment for early payments; unknown terms must not be inferred.';
