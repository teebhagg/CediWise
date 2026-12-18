# Public marketing and product education: implementation plan

**Feature ID:** CW-WEB-01
**Last reviewed:** 2026-12-12
**Status:** Owner approved local implementation direction on 2026-12-11. The guided product preview is implemented locally and has focused tests, lint, build and browser walkthrough evidence; route-claim/accessibility parity review remains open. No deployment or release occurred.
**Scope source:** CURRENT_STATE.md and every recommendation in IMPROVEMENTS.md.

## Purpose and current implementation

**Current behavior:** TanStack routes/layout, salary calculator, public copy/pricing/download links and accessibility. Use CURRENT_STATE.md for the source map and Verified/Inferred/Needs Validation distinctions. This plan covers all 3 approved recommendation(s) found in IMPROVEMENTS.md; unverified risks remain hypotheses until reproduced.

## Cross-feature order and decision gates

1. Resolve product/external gates before dependent work; authorization/privacy and data-integrity work precede refinements; enhancements follow their prerequisites.
2. Each recommendation is split into independent tasks; every later task depends on its prior task and the upstream contracts listed below.

**Cross-feature dependencies:**
- Upstream mobile release truth, CW-MOB-07/CW-ADM-02 tax rules, CW-MOB-15 pricing.

**Open decisions that block the affected work package:**
- Which features and plan prices are approved public claims for the current release?
- Should salary estimates use a remote rule source or a generated static client artifact?
- What is the intended primary conversion: app install, waitlist, newsletter or account creation?

## Data, compatibility, synchronization and offline

No data migration for copy/accessibility. Tie claims to release-ready mobile capabilities and approved tax data. Share/generated tax fixtures instead of copied rules; preserve route URLs and metadata absent explicit redirect plan.

## Architecture and alternatives

- Keep each invariant behind the narrowest existing public seam (route, hook/store, server action, Edge Function/RPC, or persisted-data contract). Prefer a deeper domain module only when at least two real callers need the same rule; apply the deletion test before extracting a shared module or adapter.
- Preferred: implement the recommendation in its current owning module and expose a stable behavior contract. Separate UI orchestration, domain rules and persistence mapping only where existing responsibilities already differ.
- Alternative: make the smallest in-place correction without extraction. Choose it when one caller owns the invariant and behavior stays local; reject it if callers still need to know persistence or retry details.
- Do not bundle unrelated cleanup. Keep existing public hook/action/RPC shapes unless the recommendation explicitly requires a versioned contract.

## Recommendation-by-recommendation plan

### A1 — Align the public salary estimate with the approved effective-dated rule set

- **Priority / effort:** P1 / L.
- **Current behavior (evidence):** **Fixed in working tree 2026-11-25 (uncommitted, not deployed):** mobile fallback, web fallback and the literacy calculator now use the GRA resident monthly PAYE schedule effective 2026-09-01, rechecked against [GRA PAYE](https://gra.gov.gh/domestic-tax/tax-types/paye/) on 2026-11-25; web and mobile tax tests pass. Hosted/production `tax_config` row and deployed website remain **Needs Validation**. See `docs/features/salary-and-tax/CURRENT_STATE.md`.
- **Intended behavior:** Consume a versioned effective-dated rule contract shared with mobile or generate clients from one canonical validated source; show rule date/source and maintain a reviewed fallback.
- **Expected user outcome:** Salary estimates become dependable for prospective and current users and do not teach stale deductions.
- **Dependencies:** CW-MOB-07 tax specification, admin tax-config publication, official GRA/SSNIT verification and client parity.
- **Risks:** A shared source can propagate a bad rule everywhere; require independent golden fixtures and approval before activation.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-web-official/src/lib/ghanaTax.ts
  - Data/API contract: CW-MOB-07 tax specification, admin tax-config publication, official GRA/SSNIT verification and client parity.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Consume a versioned effective-dated rule contract shared with mobile or generate clients from one canonical validated source; show rule date/source and maintain a reviewed fallback.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** No data migration for copy/accessibility. Tie claims to release-ready mobile capabilities and approved tax data. Share/generated tax fixtures instead of copied rules; preserve route URLs and metadata absent explicit redirect plan.
- **Dependency-ordered task checklist:**
  - [ ] **A1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **A1.2 Implement one vertical slice at a time.** Depends on: A1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **A1.3 Preserve data and recovery semantics.** Depends on: A1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **A1.4 Complete integration, E2E and review.** Depends on: A1.2 and A1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Golden outputs at bracket boundaries and effective-date cutovers across web/mobile/literacy; verify fallback and source labels.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Preview routes/CTA before deploy. Guided preview stays gated if needed; do not advertise unvalidated features or stale tax rules.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### B1 — Make route claims, conversion actions and accessibility consistent

- **Priority / effort:** P2 / M.
- **Current behavior (evidence):** **Verified routes/components:** public salary, pricing and product-education routes exist. **Needs Validation:** rendered copy parity, CTA destinations, responsive states, keyboard/screen-reader behavior and metadata in deployed pages. Relevant source: `cediwise-web-official/src/lib/ghanaTax.ts`.
- **Intended behavior:** Tie capability claims to release-ready feature state; audit each route's heading order, contrast, keyboard path, form labels, reduced motion, responsive layout and CTA destination.
- **Expected user outcome:** Prospects can understand the product and reach the right download/signup action without encountering unsupported claims or inaccessible controls.
- **Dependencies:** Current mobile release gates, shared pricing/tax data and route components.
- **Risks:** Copy parity may lag behind shipping; assign an owner and date to release-sensitive claims.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-web-official/src/lib/ghanaTax.ts
  - Data/API contract: Current mobile release gates, shared pricing/tax data and route components.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Tie capability claims to release-ready feature state; audit each route's heading order, contrast, keyboard path, form labels, reduced motion, responsive layout and CTA destination.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** No data migration for copy/accessibility. Tie claims to release-ready mobile capabilities and approved tax data. Share/generated tax fixtures instead of copied rules; preserve route URLs and metadata absent explicit redirect plan.
- **Dependency-ordered task checklist:**
  - [ ] **B1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **B1.2 Implement one vertical slice at a time.** Depends on: B1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **B1.3 Preserve data and recovery semantics.** Depends on: B1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **B1.4 Complete integration, E2E and review.** Depends on: B1.2 and B1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Automated route/axe checks plus manual keyboard and screen-reader review at small and large viewports; compare CTA links with the current store/download configuration.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Preview routes/CTA before deploy. Guided preview stays gated if needed; do not advertise unvalidated features or stale tax rules.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

### C1 — Add a guided product preview that sets realistic expectations

**Phase 5 implementation note (2026-12-12):** Added an accessible, non-persistent sample selector for monthly budgeting, salary estimates and SME records to the landing page. The three focused component tests pass; scoped ESLint and the web build pass. A local browser walkthrough verified each sample changes the panel and its route link; at the checked desktop viewport the panel no longer overlaps the floating chat widget. Mobile/responsive and broader marketing-claim parity review remain open. No external data or new service was added.

- **Priority / effort:** P3 / M.
- **Current behavior (evidence):** **Verified scope:** the public site educates and acquires; core budget workflows live in the mobile app (`docs/features/web-marketing/CURRENT_STATE.md`). Relevant source: `cediwise-web-official/src/lib/ghanaTax.ts`.
- **Intended behavior:** Provide small, accessible, clearly illustrative examples with sample data and links into the matching mobile workflow; never imply that demo values are saved.
- **Expected user outcome:** Prospects can see how a budget, salary estimate or ledger works before installing.
- **Dependencies:** Product naming, current screenshots/capability contract and privacy-safe sample data.
- **Risks:** A preview can diverge from the app; keep it versioned and test it against feature changes.
- **Affected files, modules, models and API contracts:**
  - File: cediwise-web-official/src/lib/ghanaTax.ts
  - Data/API contract: Product naming, current screenshots/capability contract and privacy-safe sample data.
- **Functional requirements and measurable acceptance criteria:**
  1. The intended behavior is observable through the named workflow or owning persistence/authorization contract.
  2. Every scenario listed in the recommendation test strategy has a deterministic test and passes (100% of listed critical cases; no critical skips).
  3. Empty, unavailable, failed and stale states are distinct where applicable; errors never appear as a successful zero/result.
  4. Retry, restart and duplicate delivery preserve existing user data and create no duplicate write or unintended external side effect.
  5. Existing supported IDs, permissions, histories and contracts continue to work, except for explicitly approved changes.
- **Architecture decision:**
  - Preferred approach: Provide small, accessible, clearly illustrative examples with sample data and links into the matching mobile workflow; never imply that demo values are saved.
  - Alternative: retain the current module and add a narrowly scoped interface/adapter only if it makes the invariant testable without widening callers; compare locality, compatibility and migration cost before choosing.
- **Compatibility and offline implications:** No data migration for copy/accessibility. Tie claims to release-ready mobile capabilities and approved tax data. Share/generated tax fixtures instead of copied rules; preserve route URLs and metadata absent explicit redirect plan.
- **Dependency-ordered task checklist:**
  - [ ] **C1.1 Define the seam and write the failing behavior test first.** Depends on: the stated product/external gates and upstream contracts. Output: explicit input/output, authorization and failure contract plus a failing test at the public seam. Acceptance: the test distinguishes current from intended behavior using independent expected data.
  - [ ] **C1.2 Implement one vertical slice at a time.** Depends on: C1.1. Output: the smallest change for each failing behavior case. Acceptance: red→green for every named success/validation branch; no unrelated refactor.
  - [ ] **C1.3 Preserve data and recovery semantics.** Depends on: C1.2. Output: forward migration or an explicit no-schema-change note; any migration includes ownership/RLS, idempotent backfill, old-client compatibility and recovery. Acceptance: existing records remain readable and offline/retry cases pass.
  - [ ] **C1.4 Complete integration, E2E and review.** Depends on: C1.2 and C1.3. Output: persistence/authorization integration tests, user journey, manual QA and separate standards/spec review. Acceptance: all cases below pass and no unresolved release blocker is hidden.
- **Unit tests:** domain calculations, validation, state transitions, mapping or formatting named in the strategy; keep these independent of network/database.
- **Recommendation test strategy:** Route tests for navigation and responsive behavior, accessibility checks and a content parity review per release.
- **Integration tests:** exercise the exported route/hook/store/action/RPC contract with the real persistence boundary in a local/test environment; cover ownership, partial failure, duplicate retry and account switching when relevant.
- **End-to-end tests:** complete the named user workflow from discovery to final saved/displayed outcome, then repeat for the relevant empty, failure, retry, restart/reconnect and accessibility cases.
- **Loading / empty / success / error / offline / rollback:**
  - Loading: keep an explicit pending state; do not replace a known value with zero during refresh.
  - Empty: distinguish a valid empty result from unavailable, unauthorized and not-yet-loaded.
  - Error/retry: retain last-known or queued work, explain next action and keep retry idempotent.
  - Offline/recovery: preserve pending work by authenticated account; resume only after identity/consent gates are satisfied.
  - Rollback: use forward correction or compensating events for user/financial data; reverse versioned configuration only after checking dependent clients. Never drop user rows to roll back.
- **Feature flag / rollout:** Preview routes/CTA before deploy. Guided preview stays gated if needed; do not advertise unvalidated features or stale tax rules.
- **Manual QA:** follow the recommendation's test strategy on a clean account and an account with existing records; include keyboard/screen-reader and large-text checks for changed UI, network interruption/retry/reconnect for persisted work, and duplicate-action checks for mutations.

## Verification commands (planned only; not run)

Run the affected package scripts after implementation. The root package has no app scripts; commands below are documented from package manifests and are not evidence of passing checks:
- `cd cediwise-web-official && npm test`
- `cd cediwise-web-official && npm run lint`
- `cd cediwise-web-official && npm run build`

## Review and release exit criteria

- Confirm the proposed route/hook/store/action/RPC test seams before implementation; implement each tracer bullet as a failing behavior test, minimal change, passing test, then review/refactor.
- At implementation time, pin the pre-change commit and review the final diff separately for repository standards and plan/spec fidelity. No code review has occurred in this documentation task.
- Keep source tests, local database behavior, simulator/device/browser behavior, deployment state and production behavior as separate evidence.
- Update CURRENT_STATE.md only when behavior is verified. Preserve unrelated working-tree changes.
- Feature exit: every recommendation task has evidence, all measurable acceptance criteria pass, and unresolved decisions or deployment gates remain visibly closed or disabled.
