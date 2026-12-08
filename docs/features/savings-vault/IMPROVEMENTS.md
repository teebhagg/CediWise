# CW-MOB-09 — Savings vault improvements

**Last reviewed:** 2026-11-28  
**Evidence basis:** `docs/features/savings-vault/CURRENT_STATE.md`; `cediwise-mobile-app/app/vault.tsx`, `stores/vaultStore.ts`, `utils/vaultCalculator.ts`, `utils/vaultSyncStatus.ts`, `components/features/vault/`, `hooks/useBudget.ts` and `utils/budgetSync.ts`. Focused local store and status tests, mobile TypeScript, scoped lint, and emulator visual review were completed. Hosted multi-device reconciliation was not exercised.

## A. Fix existing defects

No confirmed calculation defect was identified. The app currently accumulates starting balance and rollover deposits; whether that is wrong depends on the intended meaning of “vault.”

### A1. Resolve stale cached deposits against a successful empty remote result — P2

**Status: Implemented and locally verified (2026-11-28).** Focused store tests cover empty/nonempty startup, pending insert/update merge and deduplication, failure retention, empty refresh, and account/logout races. The 25-test vault store suite passed; mobile `tsc --noEmit` passed. Hosted multi-device behavior and production deployment remain unverified.

- **Evidence:** **Inferred risk:** `vaultStore` only adopts remote deposits when the result contains rows; a successful empty result can leave a prior cached balance visible. The intent may be to protect pending local writes (`docs/features/savings-vault/CURRENT_STATE.md`, `stores/vaultStore.ts`). Source path: `cediwise-mobile-app/stores/vaultStore.ts`.
- **User benefit:** Prevents a removed/cleared remote history from appearing as a current balance while preserving legitimate offline entries.
- **Approach:** Reconcile server-confirmed rows and local pending mutations separately; treat an authoritative empty result as empty, retain only identified unsynced writes, and report partial failures.
- **Complexity:** M.
- **Dependencies:** `vaultStore` local cache, `budgetSync` mutation IDs and user/account scoping.
- **Risks:** Incorrect merge can erase offline deposits or double count rollovers; define ownership and mutation ordering before changing behavior.
- **Test strategy:** Store tests for empty/nonempty remote result, pending local insert, deletion, account switch, duplicate rollover and failed refresh; database integration for multiple devices.
- **Priority:** P2.

## B. Refine existing capabilities and workflows

### B1. Name the current total according to what it measures — P1

**Status: Implemented and locally verified (2026-11-28).** The vault labels the value “Tracked savings deposits,” states it may differ from bank/MoMo balances, and shows syncing, last-sync, not-yet-synced, or saved-data-on-error status. Four status tests passed; the emulator showed the label, caveat, and successful-sync timestamp. Accessibility scaling and user-comprehension research were not performed.

- **Evidence:** **Verified limitation:** no withdrawal/outflow flow was found; `vaultCalculator.ts` totals starting balance and deposits (`app/vault.tsx`, `stores/vaultStore.ts`). Source path: `cediwise-mobile-app/stores/vaultStore.ts`.
- **User benefit:** Users do not mistake cumulative recorded deposits for cash currently available to spend.
- **Approach:** Until outflows are supported, label the number as “tracked savings deposits” and explain that it does not reconcile with a bank/mobile-money balance; show the last update state.
- **Complexity:** S.
- **Dependencies:** Vault copy, design system and accessibility labels.
- **Risks:** Copy may reduce perceived usefulness if the intended product is a ledger; confirm the product definition first.
- **Test strategy:** UI/copy assertions, large-text and screen-reader review, and user comprehension testing with representative users.
- **Priority:** P1.

## C. Add high-value enhancements

### C1. Support withdrawals and savings goals if the vault represents a real balance — P2

**Status: Closed as out of scope by the owner’s 2026-11-28 decision.** The vault remains a cumulative deposit tracker. Withdrawals, balance-ledger semantics, and savings goals are not planned; revisit only through a new product decision.

- **Evidence:** **Verified scope limitation:** route/store model deposits only; the owner confirmed deposit-tracker intent on 2026-11-28 (`docs/features/savings-vault/CURRENT_STATE.md`). Relevant source: `cediwise-mobile-app/stores/vaultStore.ts`.
- **User benefit:** Keeps the displayed balance aligned with money moved out and helps users make progress toward a named goal.
- **Approach:** Add immutable withdrawal/adjustment events with reason, date, idempotency and audit history; optionally allow named goals and scheduled contributions. Do not mutate historical rollover rows in place.
- **Complexity:** L.
- **Dependencies:** Product definition, budget transfer semantics, Supabase schema/RLS, offline queue and reconciliation rules.
- **Risks:** Double-counting transfers with expenses and cross-device conflicts; require a single ownership/event model and reversal workflow.
- **Test strategy:** Calculation invariants, duplicate/offline withdrawal retry, concurrent device and budget-transfer integration tests, accessibility review of goal progress.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** The 2026-11-25 alternatives are superseded where they conflict with the owner’s 2026-11-28 decision to keep a cumulative deposit tracker.

### D1. Ship withdrawals before automatic rollover deposits

- **Evidence:** **Verified:** budget rollover writes vault deposits automatically (`cediwise-mobile-app/hooks/useBudget.ts:883`, `:1010`); the vault has no outflow.
- **Downside:** Each cycle adds unconfirmed surplus to a total that can never decrease, so the vault overstates real savings over time.
- **Alternative:** Treat C1 withdrawals as a prerequisite for CW-MOB-04 A3 automatic Savings carry-forward, or make the carry-forward a user-confirmed sweep (CW-MOB-04 D1).
- **Disposition:** Not selected. The confirmed tracker scope keeps automatic carry-forward as a recorded deposit; no withdrawal ledger is planned.

### D2. Model the vault as goals and savings pots

- **Business context:** Users commonly save in MoMo wallets, susu groups and T-bills for specific lump sums (rent, school fees, emergencies).
- **Alternative:** Named goals with target amount/date, contributions and withdrawals as immutable events, and an optional "held in" label (MoMo, bank, susu, T-bill). This also serves the savings-pot model in CW-MOB-05 D1.
- **Disposition:** Deferred outside the approved tracker scope.

## Requirements to resolve

- **Resolved 2026-11-28:** “Vault” is a cumulative deposit tracker.
- **Out of scope:** Withdrawals, transfer-outs, available/reserved balance, goals, and scheduled contributions. A future expansion requires a new product decision.

