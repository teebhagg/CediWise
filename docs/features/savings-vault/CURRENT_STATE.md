# Feature CW-MOB-09 — Savings vault

**Last reviewed:** 2026-11-28  
**Status:** The owner confirmed the vault is a cumulative deposit tracker. Starting balance and cycle-surplus history exist in source; withdrawals and savings goals are outside the approved scope. A1 cache reconciliation and B1 labeling are implemented and locally verified.

## 1. Purpose and problem solved

**Verified:** Presents an accumulated savings balance and its starting/rollover deposits.

## 2. Target user and expected outcome

**Inferred:** Budget users who want to keep some cycle surplus visible as savings should see their starting balance, total, and deposit history.

## 3. Current capabilities and journey

Vault screen shows tracked savings deposits, a sparkline, filterable history (All, Surpluses, Initial), and a starting-balance edit dialog. It explains that the record may differ from bank or MoMo balances and shows sync status. Budget rollover may create one deposit per source cycle. Store supports remote refresh and cache initialization.

## 4. Screens, components, hooks, state, services, and persistence

- Screen/components: `cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/vault.tsx`, `components/features/vault/VaultDepositHistory.tsx`, `VaultSparkline.tsx`, `InitialBalanceInput.tsx`.
- State/logic: `stores/vaultStore.ts`, `utils/vaultCalculator.ts`, `hooks/useBudget.ts`, `utils/budgetStorage.ts`, `utils/budgetSync.ts`.
- Persistence: `vault_deposits`, `profiles.initial_savings_balance`, user-keyed AsyncStorage cache, queued profile/deposit mutations.

## 5. Rules, validation, calculations, and edge cases

**Verified:** Totals include non-negative initial and cycle-rollover deposits dated no later than now. Cycle rollover is `max(0, disposable income - cycle transaction spend)` when valid and positive; source cycle ID prevents a second rollover deposit in the local list. Starting balance is clamped to non-negative, rounded to two decimals, and updates/creates an initial deposit.

## 6. Loading, empty, success, error, and offline states

Screen has filter-specific empty state, refresh, and save error surface. A failed rollover flush rolls back local deposit and removes the queued mutation; a failed starting-balance flush restores prior local deposits and throws. A failed remote refresh retains the saved value and shows a retry hint; a successful refresh displays its timestamp.

## 7. Dependencies and integrations

Depends on budget cycles/income/expenses, recurring expenses for disposable income, tax configuration, Supabase/RLS, shared budget queue, AsyncStorage, and chart/list components.

## 8. Limitations and confusing flows

**Verified source limitation:** Reviewed UI/store models deposits and a starting balance; no withdrawal/outflow operation was found. The displayed total can therefore overstate current accessible savings if users spend from the account without an adjustment path. This is not a receipt/document vault; receipt capture is not evidenced here.

## 9. Confirmed defects and unverified failure modes

- **Confirmed scope limitation (Verified):** No withdrawal workflow is present in the reviewed vault UI/store; balance is deposit-accumulating.
- **Resolved by A1 (locally verified 2026-11-28):** A successful empty remote read replaces cached confirmed deposits while identified queued inserts remain visible. A failed/unavailable read retains saved data and does not advance the sync timestamp. See `IMPROVEMENTS.md` for test evidence and remote verification limits.
- **Needs Validation:** simultaneous rollover creation across devices and profile/deposit consistency on partial queue failure.

## 10. Performance, accessibility, security, and testability

Vault history uses FlashList; performance was not measured. Deposit amounts and notes are cached in AsyncStorage without visible app-level encryption. Filters and sparkline semantics require screen-reader/large-text review. Calculator/store tests exist; database constraints and concurrent rollover behavior were not exercised.

## 11. Missing capabilities and requirements to confirm

**Resolved 2026-11-28:** The owner selected a cumulative deposit tracker. It does not represent a reconciled available or reserved account balance. Withdrawals, transfer-outs, goals, and buckets are outside the current scope and require a new product decision before implementation.

## 12. Proposed improvements

- **Quick wins:** Label the value as tracked deposits if withdrawals are intentionally out of scope.
- **Medium effort:** Add withdrawal/adjustment entries and tests for empty remote truth versus queued local state.
- **Substantial:** Support multiple goals, contribution schedules, transfers out, and auditable balance reconciliation.

## Source map

`cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/vault.tsx`; `stores/vaultStore.ts`; `utils/vaultCalculator.ts`; `components/features/vault/`; `hooks/useBudget.ts`; `utils/budgetSync.ts`.
