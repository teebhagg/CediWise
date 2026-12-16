# Salary, deductions and tax: implementation plan

**Feature ID:** CW-MOB-07
**Last reviewed:** 2026-12-12
**Status:** Existing local tax-config review, activation, refresh/cache and downstream budget work remains partially verified. Phase 5 salary comparison now uses two explicit gross inputs and validated server/cache rules only. On 2026-12-12, seven focused mobile suites passed (247 tests) and scoped salary-calculator ESLint passed. The app launched in the iOS simulator, but the salary comparison journey was not walked through. Migration, hosted, and release state are not inferred.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** Mobile taxSync/ghanaTax/PAYE-SSNIT, budget net income, literacy calculators, public salary routes, admin tax-config and official Ghana sources. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 3 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream CW-ADM-02 canonical rules; downstream CW-MOB-04 budget, CW-MOB-11 literacy, CW-MOB-10 SME only after separate legal review, and CW-WEB-01.

**Confirmed product decisions:**
- Confirmed (2026-11-28): online server-published active tax configuration is the source of truth. Refresh at app startup and foreground; cache each validated rule locally and keep it usable offline until a newer server version is fetched. Preserve a labeled bundled estimate for a first-run install that has never fetched a server rule.

## Execution roadmap

**What server-managed rules cover:** Admins can change the active mobile PAYE/SSNIT parameters without a later app release. The app still calculates locally from the fetched rule so it can work offline. A code release is required once to ship the new refresh/cache behavior. The server does not automatically discover or verify GRA/SSNIT changes; an admin does that work.

| Step | Work | Status | Release effect |
|---|---|---|---|
| 0 | Admin-only tax-config actions; mobile startup/foreground refresh, local cache, subscriber updates, and server/cache/bundled states. | **Completed locally; release and end-to-end verification pending** | One-time app/dashboard release required. |
| 1 | Provenance and verifier record: official GRA/SSNIT HTTPS source, legal `effective_from`, rule version, validation timestamp, and authenticated verifier ID; required before activation and shown in review details. | **Completed locally; migration and rollout pending** | Additive migration and dashboard release. Legacy rows are not assigned a fabricated verifier; the current active legacy rule will be treated as unverified until an admin reviews and republishes it. |
| 2 | Version-safe publication: published rows are immutable; edits create a draft; activation validates provenance and brackets, records the admin, and supersedes the active rule. | **Completed locally; migration and runtime checks pending** | Dashboard/backend change; consumers still read the active row. |
| 3 | Mobile rule handling: validate monthly period, bracket values/rate ordering, official source and effective dates; preserve prior cache after empty, malformed or failed refresh; show rule version/date and a source link. Keep first-run bundled estimate clearly labeled. | **Completed locally; device verification pending** | One app release. Later rate-only updates need no app release. |
| 4 | Test the end-to-end publication path: admin verification and activation → new online fetch → open screen update → persisted cache → restart/offline use → reconnect to a newer rule. Include rollback and malformed/empty server rows. | **Local unit coverage completed; environment integration pending** | Dashboard action and taxSync tests pass locally, including activation concurrency guards, successful refresh/cache, empty response preservation and storage failure. Migration runtime, administrator UI journey, device restart/offline/reconnect and hosted propagation remain unverified. |
| 5 | Bring the public web and literacy calculator onto an intentional parity contract. Decide whether they fetch the active server rule, and how dated educational examples remain historically accurate. | **Open; separate follow-up** | May require web/content releases. The existing server-backed mobile path does not update these surfaces. |

**Completion rule:** Steps 1–4 close the mobile admin-to-offline workflow. After their code is released, admins can publish later rate changes without a mobile update. Step 5 is needed only for cross-surface rule parity. Keep tax calculation local unless a separate online-only service is explicitly required; moving only the arithmetic server-side would break offline calculation or require maintaining a second local engine.

## Release sequence

1. Apply the prepared additive schema migrations through the approved database workflow; this work did not apply them to a hosted database.
2. Ship the dashboard form/action changes and verify the current official rule and effective date before activation.
3. Ship the mobile refresh/cache/source-display change. On update, clients fetch the active rule and persist it. An offline client uses its last validated cache.
4. Confirm activation and client behavior in the local/test environment and supported devices. Only then treat the workflow as release-ready.

**Open decisions that block other work:**
- Which GRA/SSNIT publications and effective dates are authoritative for each future rule version?
- Which reliefs, caps, bonuses and employment classes are supported?
- How should historical salary periods select a prior rule version?
- Is VAT estimate service applicability approved by an accountant/GRA? (Separate VAT work.)

## Data, compatibility, synchronization and offline

Fetch and validate the active server rule at startup and when the app returns to the foreground. Store the complete rule plus server update time, rule year and local fetch time after each successful fetch. Keep the last validated server rule indefinitely for offline use; replace it only after validating a newer server response. On a first-run install without a server cache, label the bundled rule as an estimate. Preserve historical rule identity; do not imply that a server-updated timestamp is the rule's legal effective date.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Correct stale bundled PAYE rules and handle refresh failures safely

- **Priority / effort:** P0 / L.
- **Current behavior (evidence):** **Fixed in working tree 2026-11-25 (uncommitted, not deployed):** mobile fallback, web fallback and the literacy calculator now use the GRA resident monthly PAYE schedule effective 2026-09-01, rechecked against [GRA PAYE](https://gra.gov.gh/domestic-tax/tax-types/paye/) on 2026-11-25; web and mobile tax tests pass. Hosted/production `tax_config` row and deployed website remain **Needs Validation**. Sources: cediwise-mobile-app/utils/taxSync.ts, utils/ghanaTax.ts, calculators/paye-ssnit.ts; cediwise-web-official/src/lib/ghanaTax.ts. GRA schedule: https://gra.gov.gh/domestic-tax/tax-types/paye/.
- **Intended behavior:** Publish validated rules through the server tax-config workflow so future rate updates do not require a mobile release. Refresh online at startup and foreground, persist each valid response locally with version/update metadata, notify open salary/budget views, and keep the latest validated cached server rule usable offline until superseded. Label the bundled estimate when no server rule has ever been fetched. Source, effective date, version, verification actor and validation time are now represented in the local schema/admin workflow; migration application remains pending.
- **Local progress (2026-11-28):** Implemented server refresh at app startup/foreground, validated response caching with rule year/update/fetch metadata, listener updates for salary/budget consumers, and server/cache/bundled labels on the salary screen. The matching dashboard copy was updated. Tests, offline device behavior, storage-failure behavior, hosted configuration and release remain unverified.
- **Expected user outcome:** Prevents misleading take-home pay estimates from affecting budget decisions.
- **Dependencies:** Tax-config admin, GRA and SSNIT sources, mobile cache/fallback and website build.
- **Risks:** Wrongly applying a correct rate to the wrong tax base/relief remains harmful; older cycles may need historical effective rules.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/taxSync.ts
  - File: cediwise-mobile-app/utils/ghanaTax.ts
  - File: cediwise-mobile-app/calculators/paye-ssnit.ts
  - File: cediwise-web-official/src/lib/ghanaTax.ts
  - Data/API contract: Tax-config admin, GRA and SSNIT sources, mobile cache/fallback and website build.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Decision-specific acceptance:** A fetched server rule survives restart and remains usable offline with its year and last server-update date; a newly activated server rule replaces it on next startup/foreground refresh and updates an open calculator; failed refresh preserves the cached rule; first-run offline uses a visibly labeled bundled estimate; approved cross-surface fixtures match.
- **Architecture decision:**
  - Preferred approach: Publish official-source-reviewed PAYE/SSNIT parameters through server tax-config. Refresh online at startup and foreground, cache validated responses and metadata, and retain the latest server rule indefinitely offline. Label the bundled estimate until the first server fetch. Local source/date/version/actor fields and publication workflow are implemented; the additive migrations still need application.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Keep a validated server rule available offline without age cutoff; replace it after a valid newer server response. Keep the first-run bundled fallback explicitly labeled. Preserve historical rule identity; don't imply that `updated_at` is the legal effective date.
- **Dependency-ordered task checklist:**
  - [x] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data. Loose-bar tick 2026-12-09: `cediwise-mobile-app/utils/__tests__/taxSync.test.ts` and `ghanaTax.test.ts` present; status records server refresh and validated cache implemented.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
  - **Recommendation test strategy:** Golden calculations for every bracket boundary, representative salaries, reliefs, SSNIT caps, rounding and date transitions; cross-surface parity; verify server fetch, cache persistence across restart, offline use, failed refresh retaining cache, and a newer active rule replacing cache on startup/foreground; verify the first-run bundled estimate is labeled; verify the runtime config separately.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain the last validated tax rule when the fetch fails; retry on the next foreground transition.
  - Offline/recovery: use the last validated server rule from local storage without an age cutoff; use the labeled bundled estimate only if the device has never fetched a server rule.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not activate a rule before official-source review and cross-surface golden fixtures pass. Use staged version activation and rollback.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Explain every estimate and show its rule version

- **Priority / effort:** P1 / M.
- **Current behavior (evidence):** Mobile, web and literacy screens use distinct rule paths and do not provide a common effective-date contract. Relevant source: `cediwise-mobile-app/utils/taxSync.ts`.
- **Intended behavior:** Show the active server rule year, its last server-update time, whether the app is using a saved offline copy, the estimate assumptions, and a link to the official source. Effective date and source metadata require a follow-up schema/admin update.
- **Expected user outcome:** Lets users understand gross, taxable income, PAYE, SSNIT assumptions and why one surface may differ.
- **Dependencies:** Versioned rule payload and UX across mobile/web.
- **Risks:** Dense legal copy can obscure the useful result; progressive disclosure and plain language are needed.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/taxSync.ts
  - Data/API contract: Versioned rule payload and UX across mobile/web.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Show effective date, source link, inputs, deductions, rounding and estimate disclaimer next to the result; show a visible stale warning when a cached rule is used after refresh failure.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Use the most recently fetched validated rule from server or offline cache; label the bundled rule when no server version is cached. Preserve historical rule identity and expose whether a displayed update time is from server metadata.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Snapshot and accessibility review for long values, small screens, screen readers, old/new effective versions and the stale-rule warning.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not activate a rule before official-source review and cross-surface golden fixtures pass. Use staged version activation and rollback.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add salary scenarios and deduction explanations

**Phase 5 implementation note (2026-12-12):** Added a local monthly offer comparison with separate explicit current/offer gross inputs, SSNIT/PAYE breakdowns, monthly change, and 12× annualized take-home clearly labeled as not an annual payroll calculation. Comparisons require a validated server rule or validated cache; the main calculator retains its bundled fallback. Invalid currency text is rejected by `utils/parsePositiveGhsAmount.ts` (10 parser cases). Seven focused mobile suites pass (247 tests); scoped ESLint passes. Full mobile TypeScript remains blocked by native component typing errors in `NativeDateSelection.ios.tsx` and `PaymentMethodSelect.ios.tsx`. iPhone 17 Pro (iOS 26.3.1) now confirms the revised screen and fail-closed fallback message. The positive comparison and invalid-input states remain unverified because this install has received no validated rule. No tax rules or profile data were changed.

- **Priority / effort:** P2 / M-L..
- **Current behavior (evidence):** Current tools calculate a salary estimate; they do not establish a complete side-by-side salary/bonus/relief scenario workflow. Relevant source: `cediwise-mobile-app/utils/taxSync.ts`.
- **Intended behavior:** Add scenario inputs and a transparent monthly/annual breakdown, using the same verified rule engine and marking unsupported inputs.
- **Expected user outcome:** Helps users compare offers or annual/irregular pay without treating an annualized guess as a payroll record.
- **Dependencies:** Shared tax engine, income sources, budget projection and official rule approval.
- **Risks:** Extrapolation may not match employer payroll or tax treatment of bonuses.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-mobile-app/utils/taxSync.ts
  - Data/API contract: Shared tax engine, income sources, budget projection and official rule approval.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Add scenario inputs and a transparent monthly/annual breakdown, using the same verified rule engine and marking unsupported inputs.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** Scenarios must use the latest validated server rule or its offline cache. Preserve effective rule identity when rules are expanded to support dated scenario comparisons.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Golden scenario fixtures across pay periods, bonuses, contribution limits and effective dates.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Do not activate a rule before official-source review and cross-surface golden fixtures pass. Use staged version activation and rollback.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Strategy-review alternatives (proposed 2026-11-25)

**Status:** D1 approved by the owner on 2026-11-28; D2 remains proposed. D1's implementation is underway in the mobile fetch/cache path. D2 still requires the canonical rules decision in CW-ADM-02.

| Item | Approval gate | Changes to existing work | Order |
| --- | --- | --- | --- |
| D1 persistent offline cache | Approved 2026-11-28 | Changes A1 cache expiry and refresh behavior | A1 mobile refresh/cache work |
| D2 CI-checked bundled rules | CW-ADM-02 D1 approved | Changes A1's fallback handling | After CW-ADM-02 D1.1 |

### D1 — Staleness from effective dates

- **Files:** `cediwise-mobile-app/utils/taxSync.ts`, `utils/ghanaTax.ts`, `cediwise-web-official/src/lib/ghanaTax.ts`.
- **Tasks:**
  - [ ] **D1.1** Fixtures: cached rule in force and no newer version known (usable, any age); newer version known (stale warning); past scheduled review date (stale warning); no rule at all.
  - [ ] **D1.2** Depends on D1.1. Implement the rule-validity check on every surface; keep rule date and source visible.
- **Acceptance:** a cached validated rule remains usable offline regardless of age; after reconnect, a newer active rule replaces it; source/effective-date metadata will be shown once available in the server schema.

### D2 — CI-checked bundled fallback

- **Tasks:**
  - [ ] **D2.1** Depends on CW-ADM-02 D1. Generate bundled mobile, web and literacy rules from the canonical files.
  - [ ] **D2.2** Depends on D2.1. CI fails when any bundled version differs from the canonical version.
- **Acceptance:** a fresh offline install shows an estimate from a verified bundled rule; CI catches a deliberately stale fixture.


## Verification commands (planned only; not run)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-mobile-app && npm test -- --runInBand`
- `cd cediwise-mobile-app && npm run lint`
- `cd cediwise-web-official && npm test`
- `cd cediwise-web-official && npm run lint`
- `cd cediwise-web-official && npm run build`
- `cd cediwise-dashboard && npm test`
- `cd cediwise-dashboard && npm run lint`
- `cd cediwise-dashboard && npm run build`
- If an SQL migration/RPC changes: `npx supabase test db` against the local Supabase stack after migration and RLS tests are added.

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
