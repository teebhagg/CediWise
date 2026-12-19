# CW-MOB-10 — SME ledger and VAT estimate

**Last reviewed:** 2026-12-06  
**Evidence status (rechecked 2026-12-02):** C1 audit-history, mutation-integrity and OCR quota migrations were exercised against local Supabase; pgTAP suites passed 14, 35 and 15 assertions (64 total). Ten focused mobile suites passed 63 tests; TypeScript and scoped ESLint passed. On the iPhone 17 Pro iOS 26.3.1 simulator, the local app uploaded a synthetic receipt to OCR.Space, displayed extracted text for review, saved an expense to the local test account, then corrected it with a required reason. The detail screen showed before/after history; persisted notes contained only generic OCR provenance, not raw extracted text. A second synthetic transaction selected Card, synced to the local server and displayed Payment: Card. The scanner's labelled manual-review form exposes Card and VAT choices. CSV export initially failed in the simulator; replacing `Intl.NumberFormat.formatToParts` fixed the failure, and the rebuilt app opened the native iOS share sheet with the CSV. Synthetic test rows remain in the local test account. No remote database or deployment was used. Pasted MoMo messages and explicit-direction statement CSV create editable review drafts locally; PDF/file import is not implemented. Account deletion offers ledger export and clears the local SME cache after remote deletion, but server cascade/device cleanup were not exercised. VAT calculations remain advisory because taxable-supply classification and specialist review are absent.

## 1. Purpose and problem solved

Lets a small business record sales and expenses, review turnover and estimate VAT/threshold exposure in a lightweight ledger.

## 2. Target user and expected outcome

Ghanaian micro and small business owners who want basic transaction tracking and a rough view of VAT eligibility/exposure. Expected outcome: maintain business transactions and use exports/summary views to support bookkeeping. It is not verified as tax filing or full accounting software.

## 3. Current capabilities and journey

The SME tab routes into business setup, transaction list, single/batch entry, detail/edit and threshold view. Users select business type, create categories and record income/expenses; dashboard totals and VAT/threshold messaging are derived from stored transactions. A public website page describes the feature but is not the ledger application.

## 4. Screens, components, hooks, state, persistence

- Screens: cediwise-mobile-app/app/(tabs)/(business)/index.tsx; app/(sme)/index.tsx, setup.tsx, transactions.tsx, add-transaction.tsx, batch-transaction.tsx, threshold.tsx, transaction/[id].tsx.
- State: hooks/useSmeLedger.ts; stores/smeLedgerStore.ts; types/sme.ts.
- Persistence: utils/smeStorage.ts, smeSync.ts; Supabase sme_profiles, sme_categories and sme_transactions.
- Logic/export: utils/vatEngine.ts, smeExport.ts; public description at cediwise-web-official/src/routes/sme-ledger.tsx.

## 5. Business rules, validation, calculations, edge cases

Business type distinguishes goods, services or mixed transactions. The local engine calculates the 20% combined VAT/levies estimate. Following Act 1177, the VAT threshold monitor compares cent-rounded recorded sales for all three business types against GH₵750,000 over a rolling 12 months and subtracts stored VAT/levy amounts from inclusive revenue. The ledger does not classify taxable, exempt, zero-rated or non-supply income, so this remains a rough estimate; forecast registration, refunds, credit notes, exemptions, special supplies and input-credit eligibility remain outside scope. An optional Modified Taxation turnover estimate is implemented behind a disabled rollout flag; it uses the GRA Act 1178 3% rule for eligible individuals and raw recorded sales, with an explicit user eligibility confirmation. Accounting review and device rendering of the updated rule are not verified. See the [financial rule source ledger](../../audits/FINANCIAL_RULE_SOURCE_LEDGER.md).

SME transaction edits require a correction reason. Local migrations add row revisions, durable mutation receipts, an owner-checked mutation RPC, immutable owner-scoped audit events, and server-derived cent/VAT integrity on insert and correction. Local pgTAP and simulator correction-flow checks passed. The local receipt path used OCR.Space; per-user limits are 5 attempts/day and 30/month for eligible SME paid accounts, 10 lifetime for active SME trials, and a shared 450-provider-attempt/day cap. Failed and reserved attempts count throughout their quota windows. Raw OCR text is transient; only reviewed transaction fields and generic provenance notes persist. The OCR key remains server-side/local configuration and must not be put in the mobile app.

The current mobile source can add multiple receipt scans to one review list, edit each draft, remove/exclude drafts, and confirm them through the existing batch save/retry path. The original single-receipt scan/save was exercised locally; this new multi-receipt journey has only source/type-check evidence and still needs simulator/device E2E, including partial failure and retry.

## 6. Loading, empty, success, error, offline

Local cache plus the SME write queue support offline-first entry. `hydrateSMEFromRemote()` fetches 500-row keyset pages ordered by `transaction_date` plus `id`; startup cost still grows with history and on-screen paging/search were not measured. Current mobile source routes transaction mutations through a revision-checked RPC, preserves per-row queue order and exposes a conflict choice. Focused client tests cover replay, ordering, revision advancement and recovery. Simulator transaction list, receipt review/save, correction history, payment selection, sync status and native CSV sharing were exercised. The accessibility tree exposes labelled receipt capture/review controls, transaction fields, selection controls, the correction-reason input and transaction actions; full VoiceOver focus-order and maximum Dynamic Type checks have not been run. CSV summaries include period, currency, row counts, active filters and totals. Threshold copy explains that recorded sales are only a proxy for taxable supplies.

## 7. Dependencies

Depends on SME profile/category/transaction data, local storage, Supabase/RLS, authentication and VAT rule assumptions. Budget tracking and account profile are adjacent, but the SME ledger uses its own storage and sync code. Exports depend on formatting and file-sharing behavior.

## 8. Functional limitations and confusing flows

SME transactions are distinct from personal budget transactions; transfer/reconciliation between them is not evidenced. The SME flush path retains its separate queue and now serializes mutations per user. Product positioning may confuse a ledger/estimate with tax-compliant accounting; public copy and in-app legal explanation should match verified scope.

## 9. Defects and failure modes

- **Section 6 rank 7 source recheck (2026-12-06):** `calculateVAT` derives the inclusive combined tax fraction as 1/6 using cents; the current GRA guidance supports the 15% VAT plus 2.5% NHIL and 2.5% GETFund rates on the same base. The code applies the GH₵750,000 threshold to recorded sales for goods, services and mixed profiles, but the current GRA VAT page still describes a goods-only threshold while the reproduced Act 1177 text applies the threshold to taxable goods and services. The estimate does not classify taxable/exempt/zero-rated supplies or apply all special registration rules. Keep the calculation advisory pending specialist confirmation; no tax source was changed.
- **Sync and batch source recheck (2026-12-06):** SME state and queues are keyed by user; initialization clears the visible data on sign-out, loading checks that the same user remains active, and queue flushes verify the active session/auth generation and serialize mutations per user. The batch screen retains remaining drafts after a partial save and queues the saved subset for retry. These are source findings only: account switching, offline recovery, multi-receipt OCR partial failure/retry and device behavior were not exercised in this review. Expo remains stopped.

- **Locally addressed; device validation remains:** SME queue flushes and selected writes serialize per user, and transaction creates use stable-ID upserts. Local pgTAP verifies database duplicate delivery and RLS. Device account-switch behavior was not exercised.
- **Needs Validation:** VAT exemptions, mixed-supply classification, forecast-based registration, historical VAT rule identity, and displayed totals against current fixtures.
- **Inferred failure modes:** partial batch persistence, offline queue conflict, duplicate export or misleading threshold if imported/history data is incomplete. Reproduction not performed.

## 10. Performance, accessibility, security, testability

No scale or export performance measurement was made. SME history is also fully fetched before persistence, so transfer and memory scale with account size. Financial records are cached locally; no app-level encryption was found in the inspected SME storage path (inferred device-data privacy risk). Test VAT edge cases, queue replay, batch partial success and user isolation. Screen-reader semantics, input labels and large text need device validation.

## 11. Missing capabilities and requirements to confirm

Confirm whether the product must support invoices, receipts, inventory, multi-user businesses, tax categories, refunds, fiscal-year reporting, bank reconciliation, filing/export formats, and record retention. Determine which VAT calculations are advisory and what year/business cases are supported.

## 12. Proposed improvements

- **Quick wins:** label tax figures as estimates, show rule date and known exclusions, communicate pending sync and partial batch outcomes.
- **Medium effort:** add a canonical VAT rule table with sourced fixtures; serialize SME sync per user; add robust import/export and recovery tests.
- **Substantial:** complete and verify the proposed audit trail, define void semantics, add tax classifications and obtain review for accountant-facing exports.

## Source map

See paths in section 4; related docs/architecture/DATA_FLOW.md, docs/audits/SECURITY_AUDIT.md and CW-MOB-04 Budget tracking.

