# CW-ADM-02 — Admin learning and tax configuration improvements

**Last reviewed:** 2026-11-28
**Evidence basis:** `docs/features/admin-learning-tax/CURRENT_STATE.md`; dashboard `learning-data/`, `tax-config/`, `lib/actions/{lessons,progress,lesson-feedback,tbill-rates,tax-config}.ts`, `cediwise-mobile-app/utils/taxSync.ts`, calculators and `cediwise-web-official/src/lib/ghanaTax.ts`. Local source changes are not deployment or runtime evidence.

**Confirmed grill-me decision (2026-10-28):** Every privileged action is admin-only; delegated editor, reviewer or publisher roles are not authorized by the current requirement.

**Confirmed owner decisions (2026-11-28):** Admins verify official GRA/SSNIT values and activate the server tax rule; mobile retains the last validated server version for offline use without an age limit and replaces it after reconnecting to fetch a newer version. A first-run offline install may use the labeled bundled estimate. Local tax form/schema/actions record HTTPS source URL, legal effective date, rule version, validation time and verifier identity; immutable tax change reason/before-after history and migration application remain outstanding.

## A. Fix existing defects

### A1. Guard all service-role content and tax actions — P1

- **Evidence:** **Partial local fix (2026-11-28):** every exported tax-config action and the new quiz/glossary publishing actions check admin identity before using the service-role client. Lesson CRUD, progress and T-Bill actions remain to be reviewed/guarded. Local type and DB policy checks passed; authenticated UI and hosted behavior were not tested.
- **User benefit:** Prevents unauthorized viewing or mutation of lessons, progress and financial rules.
- **Approach:** Require verified administrator identity at every privileged action and record immutable actor, before/after and reason metadata for rule changes. If two-person approval is adopted, both accounts must independently satisfy the admin-only policy.
- **Complexity:** M.
- **Dependencies:** Admin identity/role source, service-role client, audit storage and publication workflow.
- **Risks:** Admin-only access may slow content or tax updates; any exception would require a new explicit policy. Fail closed on missing or invalid admin identity.
- **Test strategy:** Anonymous, ordinary-user, non-admin-staff and admin tests for all action families; verify audit record on success and no mutation on rejection.
- **Priority:** P1; escalate to P0 if unauthorized action access is confirmed.

### A2. Bring tax consumers onto one verified, effective-dated rule contract — P1

- **Evidence:** **Verified:** mobile salary, budget/vitals, web and literacy calculators use separate rule paths; checked-in fallback schedules were aligned to the GRA 2026-09-01 schedule. The local salary path consumes the dated/source-backed config; the other consumers do not all share it. Hosted active config is **Needs Validation**. Relevant source: `cediwise-dashboard/lib/actions/tax-config.ts` and `cediwise-mobile-app/utils/taxSync.ts`.
- **User benefit:** Prevents tax-rule edits from producing conflicting estimates across products.
- **Approach:** Define a canonical rule schema with jurisdiction, effective date, source/version, brackets, reliefs, SSNIT assumptions and rounding; publish immutable versions and consume or generate tested artifacts for every client.
- **Complexity:** L.
- **Dependencies:** Official Ghana rule verification, admin authoring, mobile `taxSync`, web calculator, literacy PAYE/SSNIT and budget income calculations.
- **Risks:** One bad release can affect all clients; require reviewer approval, staged activation, rollback and independent expected-output fixtures.
- **Test strategy:** Golden salary fixtures around every boundary/date across clients; invalid schema rejection; verify admin provenance and activation gates; verify mobile cache persistence, offline behavior, server refresh and rollback; compare remote/offline outputs.
- **Priority:** P1.

## B. Refine existing capabilities and workflows

### B1. Record verified tax-rule provenance and effective date in admin — P1 (owner-confirmed)

- **Evidence:** **Local implementation (2026-11-28):** tax-config form/schema/actions capture an HTTPS source URL, legal effective date, rule version, NHIF transfer rate, validation timestamp and verifier admin ID; published rows are immutable and activation validates provenance. The migration is prepared but not applied. Immutable before/after reason history is still absent. Relevant source: `cediwise-dashboard/app/(dashboard)/tax-config/`, `cediwise-dashboard/lib/actions/tax-config.ts`, and migration `20261128194919_tax_config_verification_actor_and_active_rule_guard.sql`.
- **User benefit:** Administrators and users can distinguish a draft from the current rule and identify stale clients.
- **Approach:** Keep the local source/effective-date/version/validation checks; add a dedicated verifying-admin identity and immutable before/after history. Show provenance in list/detail/activation review. Show client propagation state only when the app reports it; an admin activation timestamp alone does not prove every device has fetched the update.
- **Complexity:** M.
- **Dependencies:** Tax/rate schema, admin routes and client cache/version metadata.
- **Risks:** Unreviewed URLs may create false authority; validate source ownership and preserve source snapshots or references.
- **Test strategy:** Form validation, role/status transitions, generated client version checks and stale-cache UI tests.
- **Priority:** P1.

## C. Add high-value enhancements

### C1. Add staged approval, preview and rollback for rule/content publication — P2

- **Evidence:** **Needs Validation:** source review did not establish two-person approval or complete rollback for tax and lesson edits. Relevant source: `cediwise-dashboard/lib/actions/tax-config.ts`.
- **User benefit:** Reduces publication mistakes and supports accountable correction.
- **Approach:** Separate draft, review and activation; preview affected calculator outputs and lesson rendering; preserve immutable versions and allow audited rollback.
- **Complexity:** L.
- **Dependencies:** Admin identity, canonical rule/content versioning, client compatibility and audit retention.
- **Risks:** Approval slows urgent fixes; define a narrowly scoped, time-limited emergency path.
- **Test strategy:** State-machine tests, unauthorized transition tests, rollback parity fixtures and mobile/web staged propagation checks.
- **Priority:** P2.

## D. Alternative routes (strategy review 2026-11-25)

**Status:** Proposals from a document-level strategy review on 2026-11-25, with limited source spot-checks. Not approved or implemented. Where an item challenges a confirmed owner decision, the decision stands until the owner revisits it.

### D1. Keep tax rules as versioned files in the repository

- **Downside of A2/C1 as written:** An admin draft/review/activation workflow with two-person approval is large (L) for a small team.
- **Alternative:** Store canonical rules as versioned JSON in the repo, validated by golden fixtures in CI. Pull-request review is the approval step and git history is the audit trail. Publish to `tax_config` by migration or seed and generate client fallbacks from the same files. Keep the admin UI read-only for rule provenance and propagation status.

### D2. Enforce admin guards structurally and reduce service-role use

- **Alternative:** Route every privileged action through one `adminAction()` wrapper with a lint rule that fails on unwrapped exports. Where possible, serve admin reads through RLS policies keyed on an admin check with the signed-in session instead of the service-role client.

## Requirements to resolve

- Which official sources, rounding rules, reliefs and effective-date semantics govern each tax value?

