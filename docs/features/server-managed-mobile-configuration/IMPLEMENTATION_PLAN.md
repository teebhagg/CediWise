# Server-managed mobile configuration: implementation plan

**Feature ID:** CW-MOB-18  
**Last reviewed:** 2026-11-28  
**Status:** Partially implemented and verified against local source and local Supabase only. Hosted state is unverified; see `LOCAL_EXECUTION.md`.  
**Scope source:** `CURRENT_STATE.md` and `IMPROVEMENTS.md`.

## Purpose

Reduce app releases for changes to supported business values and content while preserving financial correctness, offline behavior, server authorization, and compatibility with installed clients.

## Decisions and scope

| Decision | Needed for | Gate |
| --- | --- | --- |
| Plan values and copy | WP1 | Preserve the existing prices and descriptions; no repricing |
| Tax sources and publishing | WP2 | GRA PAYE/VAT sources checked locally; broader parity remains incomplete |
| Literacy publishing | WP3 | Existing learning admins may publish; no separate reviewer |
| Remote rollout | WP4 | Limit to supported shipped code paths; preserve the MoMo hard build gate |
| Entitlement/usage boundaries | WP5 | Local source and database changes only; hosted rollout remains separate |

No plan price or plan copy was changed. Local rules and policy are not evidence of hosted state.

## Database and environment approach

Use the local Supabase database as the implementation and verification environment for migrations, RLS, Edge Function contracts, seed fixtures, and client behavior. This keeps schema iteration reversible and avoids changing real policy or user-facing values during development. Keep development fixtures clearly separate from production data.

Local-only is appropriate for building and validating the change, but not as the final operating model: mobile users need the configuration hosted by the deployed backend. After local checks pass, verify the migration and operator workflow in a dedicated staging project when available. Promote the same reviewed migration and configuration contract to production only as a separate, explicitly authorized rollout; verify the target project, active values, policies, and deployed function/client versions. Do not use production as a development database or infer hosted state from local migrations.

For mandatory app updates, first prove the policy against local fixtures and an older installed build that contains the gate. Then verify the release and policy workflow in staging. Production activation should happen only after the matching store build is available and the per-platform active policy has been checked.

## Order of work

| # | Package | Improvement | Priority | Depends on |
| --- | --- | --- | --- | --- |
| WP0 | Verify local source baseline and identify hosted evidence gaps | All | P0 | — |
| WP1 | One plan catalog and quote contract | A1 | P1 | WP0, pricing decision |
| WP2 | Complete versioned tax configuration | B1 | P0 | WP0, tax source verification |
| WP3 | Extend reviewed literacy publishing | B2 | P2 | WP0, content owner decision |
| WP4 | Remote rollout controls | C1 | P2 | WP0, feature eligibility list |
| WP5 | Server-side entitlement and quota inventory/enforcement | D1 | P1 | WP0, billing/security review |
| WP6 | Verify and document release/update operations | C2, C3 | P1 | WP0 |

WP1 and WP2 can be designed in parallel after WP0; production configuration changes require their respective decisions. WP4 and WP5 can share an entitlement inventory but must preserve distinct authorization checks.

## Work packages

### WP0 — Verify deployed baseline and data owners

- [x] Inspect current client/server source, related feature docs, migrations and admin actions.
- [x] Build and apply the feature migrations against local Supabase; run local contract/RLS fixtures. The focused test command is recorded below.
- [ ] Confirm hosted active rows, RLS/grants, deployed Edge Function versions and publish permissions. This was excluded by the local-only decision.
- [x] Complete a local source/consumer/fallback/cache matrix across plan pricing, tax, literacy, flags, entitlements/quotas and update policy; outstanding parity and runtime gates are recorded separately.
- **Local acceptance:** source presence is distinguished from local DB and hosted evidence; no secrets are recorded. Hosted acceptance remains open.

### WP1 — One plan catalog and quote contract

- [x] Preserve current prices and descriptions; define a versioned catalog from the server-owned charge amount map.
- [x] Make mobile upgrade, subscription details and SME upsell displays read the catalog; checkout still requests a fresh authenticated quote.
- [x] Connect mobile price displays, public web pricing and dashboard subscription MRR to the catalog; preserve existing values as fallbacks and normalize quarterly MRR.
- [ ] Reconcile legal/agent/SEO snapshots with the catalog and exercise network-unavailable fallback on a running app/browser.
- [x] Test catalog/quote mismatch, malformed/unsupported plan keys and catalog contract validation; a local Edge Function response was also checked.
- **Local status:** mobile and web display surfaces use the catalog; dashboard MRR reads it with the existing values as fallback. Legal/agent snapshots and running-client outage behavior remain open.
- **Rollout:** publish catalog fields before relying on them in a client; keep old response fields until supported app versions have migrated.

### WP2 — Complete versioned tax configuration

- [x] Inventory PAYE, SSNIT, NHIF and VAT source/consumer paths across mobile, web, literacy and admin; remaining static/bundled consumers are recorded.
- [x] Route mobile salary-derived PAYE/SSNIT estimates through the shared tax config when a validated server/cache rule is usable, including home/budget totals, vitals previews and setup, preference bootstrap, and the literacy PAYE/SSNIT calculator.
- [x] Add effective date, rule version, HTTPS source, validation timestamp and NHIF transfer rate to the local tax config schema/admin path.
- [x] Check the inspected Ghana PAYE row against GRA's published schedule and preserve its existing values; verify the VAT source for the current regime. Evidence and limits are in `LOCAL_EXECUTION.md`.
- [x] Require dated, source-backed validated config for the mobile salary estimate; retain the last validated server rule indefinitely offline and show its saved validation/effective dates.
- [ ] Migrate VAT and public-web consumers to the same validated payload and run cross-surface parity/boundary fixtures. Mobile VAT and public-web calculations remain separate.
- **Local status:** schema, admin validation and mobile PAYE/SSNIT consumers are implemented. The salary screen exposes provenance; other mobile estimates use the validated shared rule when available and retain the bundled fallback otherwise. VAT/web parity remains open. Offline cache has no age expiry per the latest owner-approved requirement.
- **Rollout:** deploy additive schema/API support first, seed a verified active config, then update clients. Keep the prior compatible payload during migration.

### WP3 — Extend reviewed literacy publishing

- [x] Inventory the current quiz/glossary identifiers and preserve lesson/progress IDs.
- [x] Add admin-only quiz/glossary publishing with versions, publication state and audit history; existing learning admins are publishers.
- [x] Keep bundled content as fallback and cache validated remote content locally.
- [ ] Exercise authenticated dashboard publishing/rollback and an older installed client; local content-table RLS and mobile fallback/cache contract tests passed.
- **Local status:** publishing and client paths are implemented; authenticated UI operation and old-build compatibility remain unverified.

### WP4 — Remote rollout controls

- [x] Add the supported remote flag schema, allowlist, platform/version constraints, staged rollout, audit history, cache TTL and conservative fallback.
- [x] Resolve remote flags for shipped code paths and keep MoMo's hard build-time gate authoritative.
- [x] Verify local public-read/admin-write policy behavior and the seeded conservative flag.
- [ ] Exercise remote rollout/kill-switch timing and outage behavior on a running app; unit tests cover existing defaults, while the remote timing path was not exercised end-to-end.
- **Local status:** implementation and local RLS are present; the end-to-end acceptance check remains open.

### WP5 — Server-side entitlement and quota inventory

- [x] Inventory subscription trial/downgrade writes, AI daily quota and MoMo free-tier import quota boundaries in the reviewed mobile, Edge Function and migration paths.
- [x] Move trial creation and downgrade scheduling behind authenticated Edge Functions; restrict subscription client access to own-row reads.
- [x] Make AI daily quota reservation atomic and service-role-only; preserve the existing atomic MoMo import quota.
- [ ] Prove compatibility with old installed clients and payment-provider/webhook flows before hosted rollout.
- [x] Replace the silent Free fallback on transient subscription fetch failure with a user-scoped last-confirmed tier cache, bounded by 24 hours and the recorded trial, billing or grace end; show a refresh warning. Unit tests cover expiry and account scope.
- [x] Record local evidence and rollout constraints in the billing feature record.
- **Local status:** server-owned mutation and quota paths pass local DB authorization/quota checks. Transient client fetch failures preserve an eligible last-confirmed tier and disclose stale status. Hosted rollout remains gated on client compatibility.

### WP6 — Confirm existing notices and update path

- [ ] Verify hosted `app_versions` rows and hosted policy. This was excluded by the local-only decision.
- [x] Add an admin editor for per-platform latest and minimum supported versions with validation and history; keep local policies optional by default.
- [x] Document store-first mandatory release order and rollback semantics; retain the cached confirmed mandatory decision behavior.
- [x] Keep compatibility with a backend missing the new minimum-version column, and verify forced/optional policy logic with unit tests.
- [ ] Exercise the admin editor with an authenticated session and test actual app-store availability/device behavior.
- **Local status:** schema, dashboard source, client gate and policy tests are present. Hosted rows, store availability and authenticated UI are unverified.

## Verification and release evidence

## Local verification status

See `LOCAL_EXECUTION.md` for exact local migrations and checks. WP0–WP6 have local implementation work, but the full work packages are not all complete: WP1 legal/agent price snapshots and running-client outage checks, WP2 all-consumer tax parity, WP3 authenticated publishing/old-client checks, WP4 end-to-end remote flag timing, WP5 old-client/provider compatibility, and WP6 hosted/store checks remain open. No hosted migration, function deployment, store submission or remote policy change was performed.

Do not equate local migration/function presence with production rollout. Do not run database pushes, function deployments, or store submissions under this plan without an explicit operation request and verified target project.
