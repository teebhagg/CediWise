# Feature completion plan (executor: Haiku)

**Status:** Draft, 2026-12-08. Decisions marked **[D#]** are pending owner answers; do not start a phase whose decisions are open.
**Inputs:** each `docs/features/*/IMPLEMENTATION_PLAN.md`, `CURRENT_STATE.md`, the Codex logs, and `expense-management/CODEX_HANDOFF.md` (R1–R17, U1–U4).
**Working list of open items:** 341 unchecked lines across 23 plans (snapshot in the session scratchpad).

## Key finding before any work

Many unchecked boxes are stale. Several plans' status lines say A1/B1/C1 are implemented while their `X.1`/`X.3` template steps stay unticked (for example debt-management, home-overview, expense-management). Counting boxes overstates the work. Phase 0 fixes the ledger first so later phases chase real gaps only.

## Ground rules for the executor

1. **Local only.** Supabase at `127.0.0.1:54321` (Docker). Never run `db push`, function deploys, store submissions or writes to the hosted project `ihvnyefiazsksxsrauiv`.
2. **No release builds.** Use Metro (`npx expo start --port 8081`) and the debug dev clients (`npx expo run:ios --no-bundler --device 9532A70C-5687-4631-8F18-98EEA26171E8`, `npx expo run:android --no-bundler --device Pixel_9`) only when native code changed.
3. **Test first.** Each change: failing test → smallest fix → focused tests → `npx tsc --noEmit` → full `npx jest` at phase end → pgTAP for SQL changes.
4. **Partial means investigate.** For any item marked Partial, find the root cause (reproduce, read source, check the evidence that failed) before writing a fix. Record the cause in the Codex log.
5. **UI check per item.** Each user-visible item gets a simulator/emulator walkthrough with a screenshot saved under `docs/audits/evidence/<date>-<feature>/`.
6. **Escalate, do not decide.** Stop the item and add it to "Needs owner" when it needs a product, legal, tax, payment-key or hosted decision.
7. **No commits.** At each phase gate, write a commit proposal (Intent / Content / `type(scope): message`) and wait for the owner.
8. **Status labels:** Done (local evidence complete), Local-done / hosted-pending, Partial (cause recorded), Blocked (named dependency), Needs owner.

## Phases

### Phase 0 — Reconcile the plans (no code)
For every feature: compare each unchecked box with the status line, source and tests. Tick boxes with evidence; relabel the rest using the status labels. Output: a refreshed table at the end of this file with real gaps per feature.
**Gate:** owner reviews the refreshed table. **[D3]**

### Phase 1 — Verification-only mobile items
Items where code exists and only integration/E2E/device evidence is missing. Candidates: savings-vault (A1.4, B1.4), home-overview (A1.4, B1.4, C1.4), financial-literacy (A2.4, B1.4, C1.4, C2.5), onboarding-personalization (A1.4, A2.3, A2.4, B1.4, C1.4), debt-management (A1.4, A2.4, B1.4), notifications-reminders (A1.4, B1.4, C1.4), investment-tbill (A1.4, B1.4), expense-management (A1.4, B1.4, C1.4).
Per item: write or extend the integration test, run it, walk the UI, save evidence, tick the box.
**Gate:** full Jest + tsc pass; evidence saved; commit proposal.

### Phase 2 — Partial fixes
**Scope (approved by owner 2026-12-10):** Phase 2 is iOS-only. Android parity rows (expense 13, E13, R5 Android work; Android-delegated notes on items 4, E1a, E1b, E2a, E2b, E11e) are moved to a separate Android follow-up and are not closed by Phase 2. This overrides D-Q8 for Phase 2 only.

Every Partial row in the Codex logs and plans (for example R4 rollover on device, home-overview Android large-text layout, SME A2 account-switch QA, the P1/P2 review findings in `expense-management/CODEX_LOG.md`). Per item: reproduce → root cause → failing test → fix → re-verify on device.
**Gate:** as Phase 1.

### Phase 3 — Remaining mobile build work
Real unbuilt slices: budget-tracking (A1–A3 …), debt-management C1 and D1, sme-ledger C2.4/C2.5/D3.1, subscriptions-billing WP items, investment-tbill C1/D1/D2, expense-management D1/D2, notifications D1. Each slice: TDD, migration only through `supabase/migrations/` with pgTAP, UI walkthrough.
**Gate:** as Phase 1, plus pgTAP suites pass. **[D2] [D6]**

### Phase 4 — Dashboard and web services
admin-operations D1/D2, admin-communications A1–D1, admin-learning-tax A1–B1, web-services A1–C1, authentication A1–B1. Tests via each app's own `package.json` scripts; browser walkthrough of local dashboard.
**Gate:** dashboard/web test, lint and build pass. **[D1]**

**Phase 4 progress (2026-12-11; local only):** Admin Operations B1 pagination was rechecked across all 3 pages; C1 now has a saved synthetic local support case with status-change history in the dashboard. Admin communications pages render; no email, SMS or push was queued or sent, and delivery recovery remains open. Tax config loads locally and the offline-policy copy now matches the owner's no-age-cutoff cache decision, but the source-fetch button still fails because SSNIT returns folded HTTP headers rejected by the local Edge Runtime. Web services routes render and focused tests pass; end-to-end report submission/receipt retry remains open. D1/D2 admin-operations proposals and D-series communications proposals remain parked. Authentication A1 remains paused by owner instruction. Phase 4 is not complete: independent review, specified integration/browser gates, tax-source compatibility, and the Phase 4 full test/lint/build gate remain.

### Phase 5 — Owner-requested proposal completion
The owner requested completion of account-settings-support, ai-assistance, salary-and-tax, spending-insights-cash-flow, and web-marketing on 2026-12-12. The AI direction and the salary/tax, cash-flow, and web-marketing proposals have local implementation approval. Account-support remains blocked by unresolved product choices and the explicit schema/RLS authorization gate. No hosted change or release is included.

**Kickoff (2026-12-11):** Phase 5 began with proposal review. The iOS debug app launched on the iPhone 17 Pro and reached Home; this confirms startup only and is not feature acceptance evidence. **AI assistance direction approved and implementation started (2026-12-11):** local diagnostic redaction covers the inspected AI server functions and mobile callers; malformed nudge output now fails closed before push dispatch; both scheduled notification functions have local internal-caller guards. API-first local verification additionally fixed auth-before-body-validation in `ai-chat` and `ai-analyze-cycle`, and replaced raw AI/provider/database error details with safe responses; seven AI routes rejected invalid credentials with 401 and preflight returned 200. Local schema inspection confirmed scheduled delivery logging targets nonexistent columns. Focused mobile Jest tests and helper checks pass; Deno tests are unavailable, and the mobile TypeScript check reports errors in existing unrelated working-tree files. Consent/retention, push limits, free/paid split and cost ceiling, external data-source/licensing, and allowed tax/investment-content decisions remain open. Delivery-schema repair, ordered paging, schedule callers, gateway settings, external-data, cost, and deployment checks remain open.

**Phase 5 local verification (2026-12-12):** Full mobile Jest passes (251 suites, 2,109 tests), including ten focused feature suites (269 tests); scoped lint and the iOS JS bundle export pass. Salary comparison uses separate gross inputs and validated server/cache rules; iOS source preserves malformed grouping for strict validation. Simulator evidence confirms built-in tax rules are active and comparison fails closed without a validated server/cache rule; positive comparison remains unverified. Mobile `tsc` reports two `RNHostViewProps.style` errors in `NativeDateSelection.ios.tsx` and `PaymentMethodSelect.ios.tsx`. Spending Insights ranges and summaries were verified on iPhone. The owner-approved conservative forecast is implemented locally and its flag enabled; persisted setup/forecast output remains unverified because local Supabase ports are closed and the simulator app targets a non-local backend. The inaccurate scheduled runway push is disabled locally pending alignment with the reviewed forecast. Web marketing has 315 tests across 38 files; production build passes with existing TanStack deprecation and Rollup annotation warnings; scoped lint and a desktop walkthrough across sample selectors pass. Responsive/accessibility, public-claim parity, and deployed-route checks remain open. AI reminder cancellation on consent revocation is covered by tests; remaining high-risk gaps include an in-flight nudge consent/Expo race, partial timezone coverage, and detached chat persistence. Deno is unavailable, Docker socket access is denied, and the local Supabase API is stopped, so current Edge source lacks local API/runtime verification. The booted iPhone 17 Pro (iOS 26.3.1) was displaying the salary-calculator screen in a `simctl` screenshot. Rebuild/reinstall could not be completed: Expo could not locate a Simulator app, CoreSimulatorService became unavailable after the Mac locked, `xcodebuild -workspace` rejected the workspace, and project-only build lacked the `Expo` module. No hosted changes or release occurred.

### Parked (owner decisions already open)
R5 SMS policy, R7 VAT specialist, R10/R12 semantics, R11 Paystack test keys, R17 backup gap, hosted verification items. **[D5]**

## Decisions
Recorded here as the owner answers them.

- **D-Q1 (accepted):** Mobile first (Phases 1–3) before Phase 4. R1 dashboard authorization moves into Phase 2.
- **D-Q2 (accepted):** One feature at a time, smallest first: savings-vault → home-overview → financial-literacy → onboarding → debt → notifications → investment-tbill → expense.
- **D-Q3 (accepted):** Phase 0 is a separate pass; owner reviews the refreshed table before code.
- **D-Q4 (accepted 2026-12-08):** Proposal-only features were deferred, except account deletion (account-settings-support A1), which closes in Phase 2. **D-Q20 (owner request 2026-12-12):** Finish Phase 5, including the previously deferred feature proposals; schema, RLS, local database application and hosted actions remain subject to their specific authorization gates.
- **D-Q5 (accepted):** Parked decisions stay Blocked; no defaults applied.
- **D-Q6 (accepted):** "Local-done / hosted-pending" counts as done for this run; hosted checks are a separate approved run.
- **D-Q7 (accepted):** Sequential Haiku session per phase; Opus reviews at each phase gate.
- **D-Q8 (accepted):** iOS simulator primary; Android for platform-specific items and at each phase gate.
- **D-Q9 (owner):** Commits happen after the work, not per feature during it.
- **D-Q10 (accepted):** Work on branch `dev` (created 2026-12-08 from the dirty tree). One PR `dev` → `main` at the end.
- **D-Q11 (accepted):** Before Phase 0, existing WIP is committed on `dev` in grouped baseline commits (dashboard, web, mobile, Supabase, docs), each approved by the owner.
- **D-Q12 (accepted):** Commits on `dev` at each phase gate, owner-approved; single PR to `main` at the very end.
- **D-Q14–Q19 (accepted):** Baseline: ignore local junk, agent tooling, root stub package files and video renders; commit content, seed/backup scripts and media sources; clear the old index and commit in 7 area groups (Supabase, mobile source+tests, mobile native config, dashboard, web, docs, root), each approved before it runs.
- **D-Q13 (accepted):** Executor uses ponytail at `full` level. Tests, UI evidence, plan checkbox updates and Codex log rows are mandatory and never trimmed as "extra".

## Phase 0 refreshed table (consolidated, 2026-12-09)

Counts recounted from the plans on 2026-12-09, then rechecked on 2026-12-12. Total unchecked: **303** on 2026-12-12 (305 on 2026-12-09; was 341 in the draft). The change is one fewer box each in ai-assistance (owner-decisions box ticked with the approved working defaults) and onboarding-personalization. Open `X.4` review gates: **72** across 20 features, unchanged. Boxes ticked during Phase 0: **13** (financial-literacy A2.4; budget-tracking A1.1, A1.3, A3.1, A3.3; admin-operations A1.1; admin-communications A1.1; web-services B1.1; admin-learning-tax A1.1, B1.1; salary-and-tax A1.1; momo-import A2.1, A2.3). Each tick has an evidence note in its plan. Phase 4 and Phase 5 progress notes below are not Phase 0 ticks and do not close any row.

Labels are proposals for owner review (gate D3). `X.4` boxes stay open everywhere: none records a completed device or E2E run plus separate review, which the acceptance text requires.

| Feature | Unchecked | X.4 open | Label | Real gap |
|---|---|---|---|---|
| account-settings-support | 42 | 3 | Owner requested Phase 5 completion; not implemented | CS1–CS5 and R1–R6 remain open. Support-ticket schema/RLS changes require scoped authorization. |
| admin-communications | 18 | 3 | Partial | Consent and suppression D1–D3 unbuilt; B1/C1 test mapping missing; `X.4` review. |
| admin-learning-tax | 20 | 5 | Partial; Unbuilt (D1, D2) | A2 rule schema and D1 versioned rules unbuilt; B1 migration not applied; `X.4` review. |
| admin-operations | 9 | 4 | Partial; Unbuilt (D1 wrapper) | D1 `adminAction()` and lint rule unbuilt; D2.1 targets a new table, not feedback; `X.4` review. |
| ai-assistance | 16 | 0 | Partial; policy defaults approved, implementation in progress | Local source has opt-in consent/revocation, Groq cost reservations, consented nudges, delivery ledger, paging, quiet hours and caps. Consent withdrawal now cancels AI-generated local reminders. New migration is not applied. Local Edge verification is blocked: Deno unavailable, Docker socket denied, and local API ports closed. High nudge-consent race and detached persistence remain. No authenticated inference, Expo delivery, hosted or release verification. |
| authentication | 20 | 4 | Partial | OTP sunset in source; recommendation work A1/A2/B1/C1 tracked, unmapped; provider linking and server enforcement unverified in distributed builds. |
| budget-tracking | 34 | 7 | Partial; Unbuilt (D1, D4, D6); Blocked (C1 gate) | Vault prompt, tombstones/cursor, base version unbuilt; D2 income basis and D3 trend partial; A2, B1, B2 need validation. |
| debt-management | 8 | 5 | Local-done (A, B); Blocked (C1, D1) | C1 and D1 wait on product gates; `X.4` review. |
| expense-management | 11 | 3 | Partial; Unbuilt (D1, D2) | Termly cadence unbuilt; `X.4` review. |
| financial-literacy | 3 | 2 | Local-done (A2); Partial (B1, C1) | B1.4 needs editorial approval of content (external); C1.4, C2.5 review and deletion checks. |
| home-overview | 3 | 3 | Partial (A1.4 large text and retry; B1.4 prompts; C1.4 cross-feature E2E) | Plan text states what remains open. |
| investment-tbill | 10 | 3 | Partial; Blocked (D1 external sources); Partial (D2) | D1 needs official discount-rate sources; D2 inflation rate lacks a dated admin-entered source. |
| momo-import | 18 | 5 | Partial; Unbuilt (D1); Gated (A1 release readiness) | A1/B1/C1 partly unbuilt; Android SMS policy and Play readiness are owner/release gates. |
| notifications-reminders | 9 | 3 | Partial; Unbuilt (D1) | Per-purpose preferences incomplete; device opt-in fallback unbuilt. |
| onboarding-personalization | 4 | 4 | Partial | A2.3 existing-account compatibility unverified; device walkthrough open (per plan). |
| salary-and-tax | 15 | 3 | Partial; Unbuilt (D1, D2); Gated (official rule sources) | C1 comparison implemented locally; simulator confirmed fail-closed fallback. Positive comparison needs a validated server/cache rule; B1/C1 acceptance remains open. |
| savings-vault | 2 | 2 | Local-done / hosted-pending | Hosted multi-device (A1.4) and accessibility review (B1.4). |
| server-managed-mobile-configuration | 8 | 0 | Local-done / hosted-pending (hosted-only) | Hosted rows, policies, rollout timing, old-client checks. Excluded by D-Q6. |
| sme-ledger | 11 | 4 | Partial; Unbuilt (C2.4, D2.2, D3.1); Gated (A1 VAT specialist) | Device account-switch QA, VoiceOver and large-export checks; D3.1 depends on account deletion. |
| spending-insights-cash-flow | 14 | 3 | Partial (local C1 implementation; flag enabled) | Full mobile Jest passes (251 suites/2,109 tests), including focused cash-flow tests; independent financial review passes; simulator verified insights ranges and setup entry. Persisted forecast is blocked by the stopped local API/non-local app target. D1 unbuilt. |
| subscriptions-billing | 8 | 0 | Local-done / hosted-pending | Hosted policies, old write-capable builds; TR1 trial policy owner-open. |
| web-marketing | 12 | 3 | Partial (local guided preview) | 315 web tests, scoped lint/build, and desktop walkthrough pass; responsive/accessibility, public-claim parity and deployed routes remain open. |
| web-services | 8 | 3 | Partial (local migration applied) | `20261201143000` is applied to local Supabase; hosted/provider/deployed behavior and receipt submission remain unverified; `X.4` review. |

**Still needed before Phase 0 is complete**
0. Status 2026-12-12: the table is rechecked against the plan files (counts above). Phase 0 is still open only for the owner gate below; no row was relabelled in this pass.
1. Owner review of this table (gate D3). Labels are proposals until then.
2. Account-settings-support remains proposed and unstarted; the owner’s current Phase 5 completion request has not yet scoped its support-ticket schema/RLS work.
3. Commit proposal (Intent, Content, message) after your approval.
