# CW-MOB-18 — Server-managed mobile configuration

**Last reviewed:** 2026-11-28  
**Evidence status:** Local source, local Supabase schema/RLS and focused contracts reviewed on 2026-11-28. Local implementations exist for plan catalog display, dated tax publishing, literacy content publishing, remote flags, server-owned subscription writes/AI quotas and minimum-version updates. No hosted deployment, production runtime, store availability, authenticated dashboard workflow or live payment was checked; see `LOCAL_EXECUTION.md`.

## 1. Purpose and problem

Let the team change business values, educational material, and operational controls without rebuilding the mobile app, while keeping financial decisions authoritative, recoverable, and safe for installed app versions.

## 2. Target user and expected outcome

Mobile users should see current approved prices, rules, and content. Operators should be able to publish compatible changes with clear review, effective dates, and rollback. A server change can only use screens and behavior already supported by the installed app; new native capabilities still require an app release.

## 3. Current capabilities and journey

The mobile app reads some content and configuration remotely, but behavior and fallback policy vary by area:

- **Tax:** the salary estimate reads a dated, source-backed active `tax_config`, persists validation metadata and keeps the last validated server rule usable offline without an age limit. Home/budget, vitals, preference bootstrap and literacy PAYE/SSNIT use the same config when usable, with bundled mobile rules as fallback. VAT and public-web tax remain separate.
- **Lessons:** mobile overlays remote lesson rows on bundled content. Versioned quiz/glossary tables and existing-admin publishing are now present locally; mobile validates and caches remote overrides while preserving bundled fallback.
- **Billing:** mobile and public-web pricing read `billing-plan-catalog`; dashboard subscription MRR uses the catalog and normalizes quarterly plans. Checkout still requires a fresh authenticated quote. Legal/agent/SEO snapshots and running-client outage behavior need parity coverage.
- **Update and announcement controls:** `services/versionUpdatePolicy.ts` queries the active `app_versions` row per platform. If `requires_update` is true and the installed version is lower than that row's version, startup displays a mandatory update gate with release notes and a store action. The client caches a confirmed mandatory decision so a temporary fetch failure does not unlock a known-outdated build. Optional Android store checks also exist. This can be managed without a rebuild, provided the installed app already includes this gate and the hosted row/policy is configured. Local source does not prove remote setup or deployment.
- **Feature flags:** general shipped-path flags resolve from the remote table with staged rollout, app-version constraints and short cache; fallback remains conservative. The MoMo live-import flag keeps its hard build-time kill switch.
- **Entitlements and limits:** local source now creates trials and schedules downgrades through authenticated functions, makes subscription rows read-only to clients, reserves AI daily quota atomically, and shows a stale-status notice when an eligible last-confirmed subscription tier is used for up to 24 hours. Old-client/provider compatibility and device outage behavior remain open.

## 4. Screens, components, services, persistence

- Mobile: `cediwise-mobile-app/app/upgrade.tsx`, `utils/taxSync.ts`, `utils/ghanaTax.ts`, `hooks/useTaxConfig.ts`, `stores/lessonsStore.ts`, `constants/{quizzes,glossary,featureFlags}.ts`, `services/versionUpdatePolicy.ts`.
- Backend: `supabase/functions/_shared/plans.ts`, `billing-plan-catalog`, billing quote/subscription functions, and configuration/content tables including `tax_config`, `lessons`, literacy quiz/glossary content, feature flags and `app_versions`.
- Admin: learning and tax configuration screens/actions under `cediwise-dashboard/app/(dashboard)/` and `lib/actions/`.
- Related feature records: `salary-and-tax`, `financial-literacy`, `subscriptions-billing`, `admin-learning-tax`, and `admin-communications`.

## 5. Rules and edge cases

Configuration should be typed, schema-versioned, validated before publication, and scoped to a platform/app version where needed. Each item needs a last-updated/effective date and an owner/source. Financial values require an approved source and server authority for any charge or entitlement. Client display data is not an authorization boundary. Rollbacks must account for already-installed clients and cached values.

## 6. Loading, error, offline

Remote configuration uses a last-known-good cache according to the data class. For tax, follow the latest owner-approved policy: use the last source-backed validated server rule offline without an age expiry, show its saved validation/effective date, and replace it only after fetching a newer valid active rule. A first-run install without that cache may use only the labeled bundled estimate. For prices, checkout requests a fresh server quote. Bundled educational content remains the fallback when remote content is unavailable.

## 7. Dependencies and integrations

Depends on Supabase migrations, RLS/grants, Edge Function contracts, admin action authorization, mobile caching/version compatibility, and relevant feature owners. Billing depends on Paystack quote/initiation logic; tax depends on official Ghana sources; lesson publishing depends on editorial review and existing admin workflows.

## 8. Limitations

Remote configuration cannot add routes, native permissions, new UI components, or code paths absent from an installed build. Directly exposing a table is appropriate only for non-sensitive read data with deliberate grants and RLS. An Edge Function is warranted when the response needs validation, authorization, composition, secrets, or server-side enforcement; simple public read data can remain in appropriately protected tables.

## 9. Findings and validation gaps

- **Verified in local source:** mobile tax display, app update, plan catalog and rollout flag paths have remote reads; literacy quiz/glossary have remote publishing/read/cache paths. Tax consumers beyond the salary calculator and display prices outside the mobile upgrade screen remain duplicated or bundled.
- **Verified in source:** mandatory update behavior is already implemented in the app. The policy has one active version per platform, so a mandatory flag blocks all installed versions below that version; it cannot express a separate compatibility floor and latest optional release.
- **Inferred risk:** stale or divergent client display values can confuse users, while client-only limits can be bypassed if not enforced by the server.
- **Needs validation:** hosted table policies/data, deployed functions/secrets, authenticated admin workflows, remote flag timing, device/store behavior, full price/tax parity, offline saved-tax-rule behavior on device, and current live billing.

## 10. Source map

See section 4 and the related feature documents in section 4. The architecture overview describes the app/backend boundary; this feature records local changes only and does not claim a hosted rollout.

## 11. Local validation status

Local TypeScript checks passed for mobile and dashboard. Eight focused mobile Jest suites (49 tests) and two local pgTAP files (24 checks) passed. These results do not cover hosted deployments, authenticated dashboard UI, store/device behavior, or live payment/AI providers.
