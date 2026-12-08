# CW-MOB-10 — SME ledger improvements

**Last reviewed:** 2026-12-06
**Evidence basis:** `docs/features/sme-ledger/CURRENT_STATE.md`; mobile source, focused tests and `docs/audits/FINANCIAL_RULE_SOURCE_LEDGER.md`. VAT Act 1177's amended threshold text is available here only through secondary legal reproductions; the current GRA summary remains inconsistent. Device behavior and deployed behavior were not validated.

**Section 6 rank 7 recheck (2026-12-06):** The source continues to use the 1/6 inclusive fraction and GH₵750,000 recorded-sales threshold. Current GRA guidance confirms the combined 20% rate, but its public threshold summary remains goods-only; the reproduced Act 1177 text applies the threshold to taxable supplies of goods and services. This legal-source mismatch and missing taxable-supply classifications keep A1 open for specialist review. Account-switch, offline, conflict and batch OCR partial-retry paths were inspected in source only; no device or automated tests were run while Expo remains stopped.

## A. Fix existing defects

### A1. Verify and correct VAT applicability before users rely on the estimate — P1

- **Evidence:** **Verified from current GRA Act 1151 materials:** 20% combined rate and the original goods threshold. **Secondary-source-only for Act 1177:** the amended text states the GH₵750,000 threshold covers taxable goods and services. **Implemented locally:** rolling recorded-sales tracking, exact-threshold state and VAT/levy exclusion for inclusive amounts. The ledger does not classify taxable, exempt, zero-rated or non-supply records; forecast rules and specialist review remain open. See the [financial source ledger](../../audits/FINANCIAL_RULE_SOURCE_LEDGER.md) and `cediwise-mobile-app/utils/vatEngine.ts`.
- **User benefit:** Reduces risk that SMEs make pricing or filing decisions from an unsupported tax conclusion.
- **Approach:** Keep the sourced 2026 estimate dated and clearly labelled. Add reviewed classifications for exemptions, forecast-based registration, special business cases, historical rules and rounding before expanding scope; do not infer mixed-supply status from the profile alone.
- **Complexity:** M.
- **Dependencies:** Official GRA source, accounting review, `vatEngine`, admin tax publishing and SME UI.
- **Risks:** An oversimplified rule can create regulatory exposure; retain source/effective-date provenance and do not extrapolate beyond reviewed supplies.
- **Test strategy:** Current unit cases cover trailing-window boundaries, VAT/levy exclusion, exactly-at/over-threshold states, and service/mixed classifications. Add independently approved cases for exempt supplies, forecast-based registration, refunds, rounding and device-displayed totals before sign-off.
- **Priority:** P1.

### A2. Serialize SME mutation flushes by user and preserve queue ownership — P1

- **Evidence:** **Implemented and locally verified 2026-11-28:** `utils/smeStorage.ts` serializes queue read-modify-write operations per user; `utils/smeSync.ts` serializes flushes and selected writes, blocks remaining/waiting dispatches after sign-out or account change, distinguishes routine same-session restoration, verifies ownership before acknowledging duplicate IDs, distinguishes session lookup errors, increments persisted retries, upgrades queued legacy creates without IDs, and performs stable-ID create retries as no-op upserts. Four focused Jest suites pass 21 tests and scoped ESLint passes. Local Supabase pgTAP verifies duplicate delivery preserves newer edits, affects no row on replay, and respects RLS ownership. Device account-switch behavior and deployed behavior remain **Needs Validation**. Sources: `cediwise-mobile-app/utils/smeStorage.ts`, `utils/smeSync.ts`, `supabase/tests/sme_transaction_upsert_idempotency.test.sql`.
- **User benefit:** Prevents duplicate, reordered or cross-account business transactions during concurrent sync triggers.
- **Approach:** Add per-user single-flight/serialization and selected-mutation idempotency while preserving SME-specific storage, ordering, retry and analytics rules; invalidate work on account change.
- **Complexity:** M.
- **Dependencies:** `smeStorage`, `smeSync`, auth lifecycle and Supabase mutation IDs.
- **Risks:** Shared queue mechanics can erase SME policy differences; characterize queue behavior before extraction and never share data across user keys.
- **Test strategy:** Concurrent flush, overlapping mutation, partial failure, duplicate retry, logout/account switch and offline restart tests with database-backed idempotency checks.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Make estimate, sync and export boundaries clear — P2

- **Evidence (rechecked 2026-12-01):** SME retry/conflict routing, pending-work-safe refresh, VAT-credit labeling, export validation and cents reconciliation are implemented. Screen reader names/states, status/error announcements and large-text summary-card stacking are implemented. TypeScript, scoped ESLint, seven focused suites (63 tests) and iOS bundle export pass; source spec/accessibility reviews are complete. **Needs Validation:** VoiceOver, Dynamic Type, native share-sheet focus, partial-batch device flow and large exports could not be exercised because CediWise was not running on the booted simulators. Sources: `cediwise-mobile-app/app/(sme)/index.tsx`, `transactions.tsx`, `batch-transaction.tsx`, `threshold.tsx`, `utils/smeExport.ts`, `utils/smeSync.ts`.
- **User benefit:** Owners can tell whether transactions are saved locally, synced or included in an export, and what the VAT number means.
- **Approach:** Show pending/error state, rule effective date and exclusions; include export period/currency/row count and reconcile totals against the visible ledger before sharing.
- **Complexity:** M.
- **Dependencies:** SME UI, sync queue, `smeExport.ts`, VAT rule version and data validation.
- **Risks:** Export summaries may hide excluded/invalid rows; report them explicitly rather than silently dropping.
- **Test strategy:** Golden CSV/format fixtures, empty and partial batch cases, offline sync lifecycle, large export and screen-reader status checks.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Add correction and audit semantics before extending bookkeeping scope — P3

- **Evidence:** **Locally verified 2026-12-02:** correction reasons are required; the simulator displayed owner-scoped before/after history; local Supabase pgTAP passed audit-history (14) and mutation-integrity (35) assertions; ten focused mobile suites passed 63 tests, TypeScript and scoped ESLint passed, and the local iOS rebuild succeeded. Tests cover replay/rebase, stale conflicts, ownership, historical fractional amounts, VAT compatibility and export reconciliation. Specialist accounting-policy review and full VoiceOver/Dynamic Type checks are outside this verification.
- **User benefit:** Gives business owners a traceable way to correct records while retaining a reliable ledger history.
- **Approach:** Use reversals or versioned corrections with reason/date; only then consider invoice, receipt or accountant export support as separate scoped features.
- **Complexity:** L.
- **Dependencies:** Ledger model, ownership/RLS, import and export contracts, tax classifications and domain review.
- **Risks:** An accounting-like interface can imply compliance certification; clearly state supported scope and obtain expert review.
- **Test strategy:** Immutable history, correction permissions, export reconciliation, tax-category fixtures and offline conflict tests.
- **Priority:** P3.

### C2. Scan paper records into reviewable ledger drafts — P3

**Added:** 2026-11-25. **Status (updated 2026-12-02):** OCR.Space Engine 2 is integrated for single printed receipts. The synthetic local trial and local app review/save path were exercised; local quota, transient-text and retry/error behavior are covered by tests. Handwritten and multi-page accuracy, broader sample thresholds, independent privacy/legal review and remote deployment are outside this completion.

- **Evidence:** **Verified:** FRD v2.2 F-10 "Receipt Vault" (`docs/superpowers/specs/2026-04-01-cediwise-frd-v2-2-design.md`, listed there as P2) proposes receipt photos, on-device OCR pre-fill, storage and export, but not ledger-page extraction or income/expense classification. A keyword search of `cediwise-mobile-app/package.json` found no OCR, camera or image-picker dependency. The `sme_transactions.vat_applicable` database default is `true`. **Needs Validation:** extraction accuracy on Ghanaian printed receipts and handwritten books.
- **User benefit:** Owners who keep paper records can add income and expenses with less retyping.
- **Approach:** Scan to an editable draft shown beside the image; never save a transaction without confirmation. Deliver in stages: (1) one printed receipt to one draft; (2) one ledger page to many drafts reviewed as a batch; (3) image retention, search and accountant export.
  - Suggest income or expense from context (for example, whether the business issued or received the document) and ask when unclear. Return unreadable fields as blank, not guessed.
  - Set VAT applicability explicitly on every imported row; do not rely on the database default.
  - Flag likely duplicates: the same image again, or a matching amount and date already in the ledger.
  - Choose and order the extraction providers from a test set of consented or synthetic samples. The proposed cloud design is below; on-device ML Kit remains a candidate for printed text.
  - If images are retained, use a private storage bucket with per-user access policies, enforce ownership of the image-to-transaction link, and let one ledger-page image link to many transactions. The F-10 schema sketch shows table RLS only, and its `expense_id` has no foreign key.
- **Proposed multi-provider design (aim: start within free allowances):** App capture and compression → Supabase Edge Function (auth, plan and quota checks, provider keys) → OCR provider → structuring into one common draft format → owner confirmation → existing SME save path.

  External figures below were read from vendor pages on 2026-11-25 and can change. Accuracy on target samples, account setup and production terms are **Needs Validation**.

  | Provisional order | Provider | Free allowance | Constraints and open checks |
  |---|---|---|---|
  | 1 | [Google Cloud Vision](https://cloud.google.com/vision/pricing), `DOCUMENT_TEXT_DETECTION` | 1,000 units/month (one image is one unit) | Then USD 1.50 per 1,000. [States](https://docs.cloud.google.com/vision/docs/data-usage) it does not train on submitted content. Billing-account requirement and allowance scope unconfirmed. |
  | Selected | [OCR.space](https://ocr.space/ocrapi), Engine 2 for printed receipts | 25,000 conversions/month | 1 MB file limit; free plan limited to 500 requests/day per IP. [Privacy policy](https://ocr.space/privacypolicy) says uploaded documents are deleted after processing and API IPs are logged for one month. [FAQ](https://ocr.space/faq) allows commercial use of the free API but provides no uptime guarantee. One synthetic receipt passed end-to-end local testing 2026-12-02; broader accuracy is unmeasured. |
  | 3 | [Azure Document Intelligence](https://azure.microsoft.com/en-us/pricing/details/ai-document-intelligence/) Read, F0 | 500 pages/month | [Limits](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/service-limits): 1 request/second, 4 MB, first 2 pages per request. Free tier described as for testing; production terms and data use unchecked. |
  | Optional 4 | [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) vision model | 10,000 neurons/day | Estimated 40–110 scans/day, assuming about 2,000 input and 500–2,000 output tokens per image. Handwriting support not documented. Free plan fails over the cap; [states](https://developers.cloudflare.com/workers-ai/platform/data-usage/) no training on content. Commercial terms not read. |

  - The first three give about 2,500 handwriting scans a month if every allowance applies as read. OCR.space also lists 25,000 free requests/month on Engine 2, a possible route for user-selected printed receipts if quality passes.
  - OCR providers return text, so structure it with an own parser or a text model (the existing Groq integration is a candidate; its cost and data terms are unchecked). A text model is an additional processor.
  - Not proposed: AWS Textract (free tier lasts three months), Mistral (free OCR API allowance not verified), Oracle (pricing pages not accessible).
- **Approved local scan limits:**
  - Eligible paid SME users: 30 attempts per month, at most 5 per Africa/Accra day. Active SME trials: 10 lifetime attempts. Failed, reserved and successful attempts all count.
  - Shared OCR.Space allowance is capped locally at 450 attempts per UTC day, below its published 500-per-IP daily free limit.
- **Proposed quota and fallback rules:**
  - Keep atomic server-side counters per user and provider. The approved local implementation reserves quota server-side before upload and counts failed, reserved and successful attempts.
  - No fallback provider is enabled. On quota exhaustion or provider failure, offer manual entry; do not route receipt data to a second provider automatically.
  - When all allowances are used, offer manual entry or queue the image. Never move to paid usage without an explicit decision; configure budget alerts where billing applies.
  - Disclose every processor that can receive user records, and enable a provider only after its terms are reviewed and it passes the accuracy trial.
  - Launch with one provider behind a common interface; add the next as usage nears its limit.
- **Complexity:** L.
- **Dependencies:** A1 before scanned rows feed the VAT estimate; A2 before batch saves; at least basic correction/void support from C1; capture and extraction dependencies; consent/disclosure for any third-party processing; retention and account-deletion policy; per-tier scan quotas.
- **Risks:** A wrong amount or direction distorts turnover and VAT estimates. Images can contain other people's personal details. Cloud extraction does not work offline and can incur cost. Free allowances and terms can change; quality can differ between providers; compression to meet file limits can reduce accuracy; each provider adds integration and privacy work.
- **Test strategy:** Consented or synthetic fixtures covering printed, faded, handwritten and multi-row pages with expected amount, date and direction; unreadable and non-financial images; duplicate scans; cancel before confirm; partial batch save; offline capture and retry; account switch; storage and row ownership checks; concurrent quota use, day/month reset, provider fallback and all-providers-exhausted cases.
- **Priority:** P3.

### C3. Backlog: connect the SME ledger and personal expenses through owner transfers — P3

**Added:** 2026-12-06. **Status:** Backlog; not started.

- **Evidence:** **Verified in local source:** `sme_transactions.type` allows only `income` or `expense`; `budget_transactions` requires a budget cycle and a needs/wants/savings bucket, so it holds spending rather than money received; `income_sources.type` allows only `primary` or `side` and has no transaction date. No link between the ledgers was found in the inspected SME docs and types.
- **User benefit:** A sole trader can record owner's pay and owner funding without distorting business profit, turnover or personal spending.
- **Feasibility:** **Inferred from local migrations:** possible later as an additive change, with no rewrite or backfill of existing rows. Not tested against any database.
- **Approach:**
  - Add a new owner-scoped table (for example `sme_owner_transfers`): ID, owner, direction (to personal or to business), positive amount, date, note, revision and timestamps, with RLS and cascade on account deletion.
  - Keep transfers out of `sme_transactions`, so existing profit, VAT, threshold and turnover calculations do not change.
  - Do not add a new value to `sme_transactions.type` or record a draw as a business expense.
  - Write with a stable ID through a retry-safe path.
- **Data safety rules:** New tables or nullable columns only, in a new timestamped migration. No edits to applied migrations, no drops, renames or type changes, and no conversion of existing records. Older app versions should be unaffected because they do not read the new table; verify this.
- **Not in the first slice:** Moving a record between ledgers (it deletes one side and affects audit history, SMS import links and debt payment links), duplicate-payment warnings across the two imports, and a combined cash view.
- **Open questions:** Do users run both ledgers? How should a transfer appear in personal budget income? How should an accountant treat draws and owner capital?
- **Dependencies:** Verified migration state on the target project, SME offline queue, SME export, account deletion and sign-out cleanup.
- **Risks:** Transfers will not appear in older app versions or existing exports until both are updated.
- **Test strategy:** Row counts and totals unchanged before and after migration; owner isolation; duplicate retry; offline replay; account deletion; profit, VAT and turnover unchanged by transfers.
- **Priority:** P3.

## D. Alternative routes (strategy review 2026-11-25)

**Status (rechecked 2026-12-02):** D1.1–D1.3 are locally verified behind a disabled rollout flag. D2 parses pasted MoMo messages and supported explicit-direction CSV statement content into local review drafts; direct PDF/file import is not included. D3 export-before-delete and local cache cleanup are implemented; server cascade/device cleanup are unverified. D4 uses the shared outbox and has focused local tests; device account-switch QA is unverified. C2 single printed-receipt OCR is implemented and locally verified; broader page capture, retention, specialist provider review and remote rollout remain separate scopes.

### D1. Prioritize threshold tracking and turnover tax for micro-businesses

- **Downside of A1 focus:** Most micro-businesses are likely below the GHS 750,000 goods VAT registration threshold cited in A1, so a VAT estimate serves few users.
- **Alternative:** Show progress toward the VAT registration threshold, and evaluate a turnover-tax estimate under GRA's modified taxation scheme for small traders. **Implemented and source-verified locally 2026-11-28:** GRA's [Act 1178 notice](https://gra.gov.gh/wp-content/uploads/2026/09/Amendments-To-The-Income-Tax-2015-Act-896_Updated-1.pdf), effective 2026-09-01, specifies 3% for eligible individuals with annual turnover above GH₵20,000 and up to GH₵750,000. GRA's [MTS eligibility guidance](https://gra.gov.gh/modified-taxation/) confirms resident, business-income, Ghana-source and non-VAT conditions plus disqualifications. A separate MTS landing page retains the superseded GH₵500,000 ceiling; the estimate uses the later Act 1178 notice and states its source/date. D1.3 is behind a disabled-by-default rollout flag. Device and production rollout were not verified.

### D2. Import MoMo merchant records before OCR of handwritten books

- **Downside of C2:** Handwriting likely needs cloud vision: per-scan cost, no offline use, unproven accuracy.
- **Alternative:** Import MoMo merchant statements and user-shared message text first, reusing the CW-MOB-13 parser; then printed receipts on device; handwritten pages last.

### D3. Do not retain records after account deletion for statutory periods

- **Downside:** C2 requirements cite 6–7 year record retention. That obligation belongs to the taxpayer, not CediWise.
- **Alternative:** Offer an export before deletion, then delete fully per CW-MOB-16.

### D4. Use the shared outbox for A2

- **Alternative:** Solve the SME serialization gap through the shared outbox (CW-MOB-04 D5) with SME ordering as configuration, instead of a second bespoke queue.

## Requirements to resolve

- Which business types, VAT supplies and accounting outputs are explicitly supported?
- Is the SME ledger for bookkeeping estimates, or is tax/compliance reliance expected?
- What does an export need to contain, and which correction/audit guarantees are required?
- For scanning (C2): which document types come first, may images leave the device, are they retained and for how long (F-10 cites a 6-year GRA requirement but sets a 7-year minimum; neither was verified), how does deletion interact with retention, are the proposed scan limits and providers accepted, and may trial or free users consume shared allowances?

