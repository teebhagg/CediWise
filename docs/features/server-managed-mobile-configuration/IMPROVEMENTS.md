# CW-MOB-18 — Server-managed mobile configuration improvements

**Last reviewed:** 2026-11-28  
**Status:** Partially implemented locally. Completed source/schema work is recorded below and in `LOCAL_EXECUTION.md`; remaining items are verification gates or proposals. No hosted deployment changed.

## A. Remove high-risk duplication

### A1. Serve a single approved plan catalog — P1

- **Evidence:** Mobile upgrade display copy/prices live in `cediwise-mobile-app/app/upgrade.tsx`; server charge amounts live in `supabase/functions/_shared/plans.ts`; related billing docs identify additional display-price copies.
- **Implemented locally (2026-11-28):** Added a typed public Edge Function catalog sourced from the shared charge amount map. Mobile upgrade, subscription details and SME upsell validate/use catalog prices; checkout still requests a fresh authenticated quote and refuses a mismatched plan or amount. Existing prices and copy are preserved.
- **Remaining:** legal/agent/SEO price snapshots remain static. Mobile, public web pricing and dashboard MRR now read the catalog with explicit fallback values. Contract tests cover schema, unsupported keys, quote mismatch and invalid amounts; running-client network-outage fallback remains unverified.
- **Risk:** published prices and terms are business commitments; owner must approve amounts and copy before publication.

## B. Centralize configuration that already has a remote path

### B1. Make tax rules complete, dated, and safe under outage — P0

- **Implemented locally (2026-11-28):** Added effective date, rule version, HTTPS source, validation timestamp and NHIF transfer rate to the local schema/admin workflow. The salary calculator uses a source-backed validated rule, persists provenance, and keeps the last validated server rule usable offline without age expiry. The inspected PAYE row was checked against GRA.
- **Implemented locally (2026-11-28):** mobile home/budget totals, vitals previews/setup, preference-based budget bootstrap and the literacy PAYE/SSNIT calculator now read the shared tax config when a validated server/cache rule is available, with the bundled 2026 rule as fallback.
- **Remaining:** migrate mobile VAT and public-web tax calculations to the same payload and add cross-surface boundary/parity fixtures. Static literacy examples also remain separate. The latest owner-approved outage policy has no cache-age expiry; saved validation/effective dates remain visible.
- **Acceptance remaining:** parity fixtures cover all consumers; authenticated admin publication and device offline behavior are exercised; the UI shows the saved rule date.
- **Risk:** incorrect rules can mislead financial decisions. Do not change rates or calculations as part of a transport refactor without source verification and review.

### B2. Expand remote literacy publishing — P2

- **Implemented locally (2026-11-28):** Existing learning admins can publish versioned quiz sets and glossary rows; service-role-only history records publish/unpublish actions. Mobile validates remote rows, caches last-known-good content and retains bundled fallback. Lesson/progress IDs remain unchanged.
- **Remaining:** exercise authenticated dashboard publication/rollback and an older installed client.
- **Acceptance:** partial or malformed remote content does not remove bundled lessons; quiz/progress IDs remain compatible; published content has an attributable reviewer/source and can be rolled back.
- **Risk:** schema changes can invalidate saved progress or calculator links. Preserve IDs and migrate in backward-compatible steps.

## C. Add a narrowly scoped remote operations control plane

### C1. Add remote rollout flags for code paths already shipped — P2

- **Implemented locally (2026-11-28):** A remote allowlisted flag table, admin manager, staged rollout, platform/minimum-version constraints, short cache and conservative defaults are present. MoMo remains protected by its hard build-time gate.
- **Remaining:** verify remote timeout, rollout and kill-switch timing end-to-end and confirm every protected capability remains server-authorized.
- **Acceptance:** flag response is typed, app-version aware, and safely defaults on timeout; rollout and kill-switch changes are auditable; authorization cannot be granted by a client flag.

### C2. Publish user-facing operational notices — P3

- **Evidence:** app version policy and announcement infrastructure already exist in source.
- **Proposal:** use those existing paths for maintenance notices, release notes, and service availability messaging instead of adding another configuration mechanism. Confirm hosted state and operator workflow before expanding scope.

### C3. Operate the existing mandatory update gate safely — P1

- **Evidence:** **Verified:** `services/versionUpdatePolicy.ts` reads one active `app_versions` row per platform. `requires_update=true` blocks every installed version below that row and the app shows release notes/store action. A confirmed mandatory decision is cached across transient fetch failures. The account-settings feature records local simulator evidence; hosted policy and store behavior remain unverified.
- **Implemented locally (2026-11-28):** Added a nullable per-platform minimum version, admin editor/history and client comparison with a legacy-schema fallback. Policy unit tests cover optional/mandatory behavior. Local rows remain optional by default.
- **Remaining:** authenticate and exercise the dashboard flow, verify store availability with an installed build, and independently confirm hosted rows and policies before rollout.
- **Risk:** setting the current single version row mandatory blocks all older builds. Publishing before the store has the build may strand users at the gate. A client-only gate is not a security control for server APIs.

## D. Keep sensitive policy server-authoritative

### D1. Inventory and enforce server-side entitlements and quotas — P1

- **Implemented locally (2026-11-28):** Trial bootstrap and downgrade scheduling are authenticated Edge Function writes; client subscription access is own-row read only. AI daily usage uses atomic service-role reservations; the existing MoMo import quota stays database-enforced.
- **Implemented locally (2026-11-28):** transient subscription fetch failures use a per-user last-confirmed tier cache for up to 24 hours and only through the recorded trial, paid period or grace end; the Subscription screen discloses stale status.
- **Remaining:** verify old-client compatibility before hosted rollout and exercise provider-backed AI usage in an environment with a configured Groq secret.
- **Acceptance:** direct requests without entitlement are rejected; limits are atomic under concurrency where applicable; offline display does not extend paid access.

## Cross-cutting requirements

- Version and validate every response; reject unknown incompatible schemas safely.
- Record who approved/published financial or public-facing changes and when they take effect.
- Separate public read configuration from privileged operations; enforce RLS or authenticate the Edge Function as appropriate.
- Define cache age, outage presentation, and rollback behavior per data class.
- Confirm hosted policies, deployed functions, and data independently; repository source alone is not deployment evidence.
