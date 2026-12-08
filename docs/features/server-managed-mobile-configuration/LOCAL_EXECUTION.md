# CW-MOB-18 local execution record

**Last reviewed:** 2026-11-28  
**Scope:** Local source and local Supabase only. No hosted project, live user data, store listing or payment provider was changed.

## WP0 — Baseline and evidence boundary

- Reviewed mobile, dashboard, web, Edge Function, migration and related feature-doc paths. The source/consumer/fallback/cache matrix and remaining parity/runtime gates are recorded below and in the implementation plan.
- Local migrations were applied and recorded for this work. No hosted migration history or deployed function state was queried or changed.
- The local active iOS and Android update rows were `0.3.2`, optional, with no minimum version set before this implementation. The local active tax row was inspected. Hosted rows, policies, secrets and operator permissions remain unknown.

| Area | Local source and consumers | Fallback/cache behavior | Remaining boundary |
| --- | --- | --- | --- |
| Plan pricing | Shared Edge Function catalog; mobile and public-web pricing; dashboard subscription MRR | Prior bundled prices remain fallback; checkout still requires a fresh authenticated quote | Legal/agent/SEO snapshots and running-client outage behavior remain open |
| Tax | `tax_config`; mobile `taxSync`/`useTaxConfig`, salary-derived PAYE/SSNIT consumers and literacy calculator; web salary tools; dashboard tax-config admin; separate SME VAT engine | Validated mobile server rule persists for offline use without age expiry; unavailable/invalid config falls back to bundled mobile rules outside the salary screen | Web/VAT parity, other tax treatments and device behavior remain open |
| Literacy | Published quiz/glossary tables; dashboard learning admins; mobile literacy content | Last-known-good remote cache and bundled content fallback; invalid remote rows are rejected | Authenticated UI publishing/rollback and older-client compatibility remain open |
| Feature flags | `mobile_feature_flags`; dashboard controls; allowlisted mobile consumers | Five-minute remote cache with local/environment defaults; MoMo also keeps its build-time gate | Running-app rollout and kill-switch timing remain open |
| Entitlements and quotas | Subscription Edge Functions, own-row subscription reads, AI reservation function and existing MoMo DB quota | Per-user subscription cache for up to 24 hours, bounded by entitlement dates; quota enforcement remains server/database-side | Old clients, provider flows and device outage behavior remain open |
| Update policy | `app_versions`; dashboard per-platform editor; mobile update gate | Optional if no policy; confirmed mandatory decision is cached through transient failures | Hosted policy, authenticated editor use and store/device behavior remain open |

## WP1 — Plan catalog

- Added `supabase/functions/_shared/planCatalog.ts` and the public `billing-plan-catalog` GET function. It uses the shared charge amounts in `plans.ts`.
- Mobile upgrade, subscription-details and SME-upgrade displays read the catalog through a shared validated hook and fall back to bundled values if the response is unavailable or malformed. Checkout continues to request an authenticated, current quote and refuses a quote with a mismatched plan/amount.
- Public web pricing cards read the same catalog and preserve current values as fallback. The dashboard subscription MRR action also reads it and normalizes quarterly charges to monthly equivalents.
- Existing amounts and descriptions were preserved: Budget GHS 15 monthly / GHS 39 quarterly; SME GHS 25 monthly / GHS 65 quarterly. The local function response was checked. No charge was initiated.
- Legal terms and agent/SEO snapshots remain static text, with current values preserved. Dashboard and web retain the previous values as fallback. The browser hook itself was not exercised against the local function, and running-client network outage behavior remains unverified.

## WP2 — Tax configuration

- Local schema adds effective date, rule version, source URL, validation timestamp and NHIF transfer rate. The tax admin action validates Ghana publication metadata, bounds and source format; the active local tax row's existing values were preserved.
- The active Ghana 2026 monthly row matched the GRA resident PAYE bands checked on 2026-11-28 and the locally recorded 5.5% employee SSNIT rate and GHS 69,000 cap. The inspected sources were [GRA PAYE](https://gra.gov.gh/domestic-tax/tax-types/paye/) and [GRA's 2026 VAT notice](https://gra.gov.gh/news/portfolio/notice-to-all-vat-registered-taxpayers/). This does not establish that every tax treatment in the app or every VAT path is correct.
- Mobile `taxSync` caches validation metadata and the salary calculator suppresses an estimate when rules are missing, future-effective, unvalidated or lack source provenance. Per the latest owner-approved outage policy, a source-backed validated server rule remains usable offline without age expiry until a newer valid server row is fetched; its saved date remains visible. Focused tax tests cover provenance, future dates and indefinite offline use.
- Mobile home/budget totals, vitals previews/setup, preference-based budget bootstrap and the literacy PAYE/SSNIT calculator now use the shared tax config when a validated server/cache rule is available. Other mobile consumers fall back to the bundled 2026 rule when it is not.
- **Incomplete:** mobile VAT, public website calculations and static literacy examples do not consume one remote validated payload. Cross-surface parity has not been demonstrated.

## WP3 — Literacy content publishing

- Added local schemas for published quiz/glossary content and service-role-only audit history. Public clients can select published rows; direct client publishing is denied.
- Added an admin-only dashboard publishing path for quiz sets and glossary entries, version and publication state, and audit history. Existing learning admins are the authorized publishers.
- Mobile validates remote records, caches last-known-good content and retains bundled fallback. Lesson/progress identifiers remain unchanged; quiz attempts are associated with the quiz version.
- Local contract tests cover fallback, cached overrides/additions and malformed cache. Local database checks cover published-only reads and denied client writes. **Not exercised:** an authenticated admin publishing through the UI, rollback through that UI, and an older installed build.

## WP4 — Feature flags

- Added the local flag table, seeded the value-first onboarding flag disabled at 0%, public read-only access, admin history and dashboard controls. The supported allowlist excludes MoMo.
- Mobile resolves remote flags with short caching, platform/minimum-version constraints and stable staged rollout. Local/environment fallbacks remain; the MoMo hard build-time gate remains authoritative.
- Local DB checks verified the seeded conservative row and client read/write policy. Focused flag unit tests cover defaults and resolution, but running-app rollout/kill-switch timing and outage behavior were not exercised end-to-end.

## WP5 — Entitlements and quotas

- Applied `20261128163755_server_owned_subscription_entitlements.sql` locally: client grants are limited to own-row subscription reads; privileged writes move to service-role Edge Functions.
- Added authenticated `billing-bootstrap-subscription` and `billing-schedule-downgrade` functions. Anonymous local calls returned 401. Client tier initialization and downgrade scheduling no longer mutate subscription rows directly.
- Added `20261128165811_ai_chat_atomic_quota_reservations.sql` and updated `ai-chat` to reserve, complete and release usage atomically. Service-role-only DB tests cover the daily limit and idempotent reservation handling. The existing MoMo import quota remains enforced by its atomic database trigger.
- Local pgTAP authorization/quota checks passed. An `ai-chat` local request could not exercise the provider path because the local `GROQ_API_KEY` is not configured; the function returned its safe misconfiguration error.
- Mobile now stores the last server-confirmed subscription tier per user. On transient fetch failure it reuses the cache for at most 24 hours and only through the recorded trial, paid period or grace end; expired, malformed and other-user entries are rejected. The Subscription screen discloses stale status, and logout/account switch removes the prior user's cache.
- **Rollout constraint:** an older installed client may still attempt subscription writes. Do not apply this policy remotely until compatible clients are released and the minimum-version strategy has retired incompatible builds. The client-side offline fallback is locally covered by unit tests; device outage behavior remains unverified.

## WP6 — Update policy

- Added the nullable `app_versions.minimum_supported_version` column, validation and local policy history. Existing local rows remain optional and unset by default.
- Dashboard source has an admin-only per-platform latest/minimum version editor with validation and history. Mobile compares the minimum floor when present, retains legacy policy behavior when absent, and caches a confirmed mandatory decision across transient fetch failures.
- Local unit tests cover optional/mandatory policy and older-schema fallback. Authenticated dashboard use, a real installed older build, store availability and hosted policy remain unverified.

## Local verification

- Applied local migrations: `20261128160112`, `20261128162034`, `20261128162259`, `20261128162953`, `20261128163743`, `20261128163755`, and `20261128165811`. Other already-pending local migration files were not applied by this work.
- `supabase test db supabase/tests/server_managed_mobile_config.test.sql supabase/tests/ai_chat_quota_reservations.test.sql --local`: 24 pgTAP checks passed.
- Dashboard and web `npx tsc --noEmit` checks passed after the cross-surface catalog changes. Their plan-catalog Vitest suites each passed 3 tests.
- Focused mobile Jest run passed: 14 suites / 180 tests covering version update policy, update startup, tax sync/offline rule, feature flags, literacy content, plan catalog/quote validation, tier gating, offline subscription cache, PAYE/SSNIT conversion, budget preference bootstrap and vitals income helpers.
- The current mobile project-wide `npx tsc --noEmit` reports pre-existing `stores/debtStore.ts:444,457` type errors (`scheduledPaymentAmount` allows `null` in one source shape but not `Debt`). No errors were reported in the mobile files changed for CW-MOB-18.
- Local `billing-plan-catalog` returned the preserved plan keys, amounts and copy. Local bootstrap/downgrade calls rejected anonymous access with 401.
- Full mobile build, simulator UI, authenticated dashboard interactions, hosted deployment and live billing/provider behavior were not tested.
