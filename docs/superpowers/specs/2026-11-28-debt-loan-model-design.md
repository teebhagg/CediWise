# Debt loan types and payoff assumptions

**Status:** Approved design; D1 implementation is present in source, pending validation.  
**Feature:** CW-MOB-08, D1; prerequisite for C1 strategy comparisons.  
**Date:** 2026-11-28

## Problem

Debt records currently contain `total_amount`, `remaining_amount`, `monthly_payment`, and an optional numeric `interest_rate`. The app presents the rate as entered and labels payoff estimates principal-only. The record does not identify whether the rate is flat, periodic, annual, or reducing-balance, and it does not capture quoted total repayable or early-payment terms. Applying one interest formula to these records would create unsupported precision.

## Goal

Represent common loan quote structures explicitly and retain enough user-entered contract data to distinguish verified contract facts from unknown terms. D1 is a data-capture and compatibility change; it does not introduce interest-aware projections. Existing estimates remain principal-only until C1 has a separately approved calculation design. Existing debts and repayment records must remain readable and retain their current meaning.

## User experience

The Add Debt flow adds a loan-type choice:

- **Reducing balance** — interest is quoted against the outstanding balance. D1 records the rate period; it does not produce projections. Future C1 eligibility requires an explicitly supported periodic-rate convention.
- **Flat rate** — lender quotes interest against the original amount for the term.
- **Fixed total to repay** — the offer states a total amount due across the schedule, including agreed interest and mandatory charges.
- **Unspecified** — selected for existing records and available when the user cannot verify the offer terms.

The Add Debt and Edit Debt flows show the loan-type, rate-period, contract-total, term, payment-frequency, installment, next-payment-date, and prepayment fields. The flow continues to support the existing name, total amount, remaining balance, and entered rate. It labels rate units and loan type separately, does not call an entered rate APR, and never invents missing terms. For fixed-total and flat-rate offers, users may enter the quoted total repayable and term. Missing values are allowed for tracking, but mark the record incomplete for future projections. For reducing-balance offers, capture whether the rate is quoted monthly, annually, or is unknown. D1 does not calculate or convert rates.

The scheduled installment amount is the amount due each time at the selected repayment frequency. For new monthly schedules, `monthly_payment` mirrors `scheduled_payment_amount`. For new non-monthly schedules, `monthly_payment` is zero so existing monthly-based payoff dates are disabled. Legacy rows are backfilled as monthly with the new installment amount copied from `monthly_payment`.

The debt detail view shows the selected type, quoted amount and term when present, and whether prepayment terms are known. Existing repayment history and budget links are unchanged.

## Data contract

- Add nullable `loan_type` with values `unspecified`, `reducing_balance`, `flat_rate`, and `fixed_total`. Treat null and missing values as `unspecified` for legacy compatibility.
- Add nullable `interest_rate_period` with values `monthly`, `annual`, and `unknown`. `monthly` means the quoted rate applies once during each monthly period and is the only rate period eligible for a future monthly calculation model. D1 does not calculate interest. Do not convert annual rates.
- `interest_rate` is stored in percentage points, matching the existing form: `12` means a quoted 12%, not `0.12`. `interest_rate_period` records the quote period only; it does not assert APR, effective annual rate, or compounding convention.
- Add nullable `quoted_total_repayable`, meaning the full scheduled amount in the original offer over its stated term, including required interest and mandatory charges. It is not the current remaining balance and is never substituted for `remaining_amount`.
- Add nullable `term_count` and `term_unit` (`days`, `weeks`, `months`, `years`, `unknown`) for the stated term. Both must be present together; `term_count` must be a positive integer.
- Add nullable `repayment_frequency` (`daily`, `weekly`, `biweekly`, `twice_monthly`, `monthly`, `quarterly`, `other`, `unknown`), nullable `scheduled_payment_amount`, and nullable `next_payment_date`. The amount is per installment, not a monthly equivalent. Backfill existing rows as `monthly` and copy `monthly_payment` to `scheduled_payment_amount`; new records may choose another frequency. Unsupported or unknown frequencies have no payoff date.
- `next_payment_date` is an optional ISO calendar date for the next contractual installment. Validate that it is a real calendar date; D1 displays it but does not use it to calculate an estimate.
- Add nullable `prepayment_treatment` with values `reduces_cost`, `does_not_reduce_total`, `not_allowed`, and `unknown`. Missing values map to `unknown`. This is contract metadata only in D1. Unknown treatment blocks the debt from future interest-based strategy rankings.
- Keep `total_amount`, `remaining_amount`, `monthly_payment`, and `interest_rate` intact. Do not backfill their semantics from assumptions or rewrite existing balances. Keep the rate snapshot in payment history as the numeric rate entered at that time; do not relabel historic snapshots with a unit that was not captured.

## D1 behavior and C1 gate

- D1 leaves payoff estimates principal-only and labels them accordingly. Existing monthly estimates continue for legacy and new monthly records. Non-monthly schedules do not receive a monthly-based date estimate.
- D1 does not interpret the rate, amortize reducing-balance loans, calculate remaining contractual payments, or estimate interest savings. Those calculations belong to C1's separate design and must use independently verified fixtures.
- C1 is what-if only. It must not change debts, budget allocations, or payment history.
- C1 must exclude a debt from interest-based rankings if cost inputs are incomplete, its payment frequency is unsupported, or prepayment treatment is `unknown` or `not_allowed`. It must explain which input is missing and must not silently treat missing cost as zero.
- C1 may compare strategies only over debts whose modeled costs and payment rules are comparable. It must preserve scheduled payments, apply only an explicitly entered extra monthly amount, and show interest saved only when every included debt has a supported cost model.

## Migration and compatibility

Use an additive Supabase migration. Existing rows receive no inferred loan type, quoted total, term, rate period, or prepayment behavior. They load as `unspecified` for loan terms, retain their current principal-only estimate, and remain editable. Existing rows are marked monthly only to preserve the meaning already encoded by `monthly_payment`. New fields flow through the debt store, local cache, mutation queue, and Supabase row mapping. The migration must include owner-safe write behavior and preserve existing RLS and user scoping. No live database change is included in this design.

## Failure and validation behavior

- Reject invalid enum values and non-finite or non-positive quoted totals/installment amounts when supplied. Require term count and unit together; validate positive integer count.
- Do not reject or hide a debt because optional contract terms are absent; preserve the selected type but mark the record incomplete for future projections.
- Do not compare quoted total repayable directly with current remaining balance: the former is the original contract total while the latter is the current user-entered balance. Preserve both separately.
- If save/sync fails, preserve the user's changes in the existing account-scoped outbox and show pending/error state. Retries remain idempotent.
- If repayment frequency is non-monthly, show no monthly-based payoff date rather than treating the installment amount as a monthly payment.

## Verification

- Unit tests cover each loan type, missing/legacy values, rate-period metadata, term and total validation, unsupported frequencies, and the rule that D1 does not change interest-aware calculation behavior.
- Migration tests prove old rows remain unchanged and load with unspecified terms; RLS and account-scoped persistence are checked in the local database test suite.
- Store and UI tests cover monthly compatibility mapping, offline save, restart/reload, retry, edit, and unchanged repayment history/budget links.
- C1 strategy tests (in a later plan) verify that unknown or incomparable cost inputs are excluded, estimates do not mutate actual budgets or debts, and interest-savings output is hidden when any included debt lacks a supported model.
- Device, accessibility, linked-project deployment, and production checks remain separate release validation gates.

## Scope boundaries

This design covers D1's loan type and contract data model and defines gates for using those data in C1. It does not deploy the migration, change existing balances, apply payments, give personalized financial advice, or authorize interest-based comparisons for legacy records. The single RPC and outbox repayment path (D2) is already implemented in A2 and is not redesigned here.
