# Security audit

**Last reviewed:** 2026-11-28 (CW-MOB-18 scoped authorization follow-up)
**Method:** Source review of privileged dashboard actions and local DB grants/RLS related to mobile configuration and subscriptions, plus earlier auth/storage, SMS and HTML-sink findings. Local pgTAP checks ran for the new table policies. No deployed action was invoked, no malicious request was sent, and no remote database, production header or provider was inspected.

## Executive summary

The previously reported dashboard action guard gaps are no longer visible in the current local source: privileged exported actions check administrator identity before service-role access, and the public web feedback-list action is absent. Focused local authorization tests pass. Deployed action reachability and deployed code remain unverified. Budget financial data is stored in AsyncStorage without application-level encryption.

## Findings

### SEC-001 — Privileged dashboard Server Actions require per-action authorization

- **Rule ID:** NEXT-AUTHZ-001 — authorize each privileged server action
- **Severity:** High impact if an unguarded deployed version is reachable; no such path was confirmed in this source review.
- **Location:** Privileged exports under `cediwise-dashboard/lib/actions/`; public web feedback functions under `cediwise-web-official/src/serverFns/feedback.functions.ts`.
- **Evidence:** **Scoped source recheck (2026-12-05):** all 19 dashboard files marked `"use server"` were inventoried. Privileged actions use `requireAdminActionUser()`, a local `requireAdminUser()`, or `requireAdmin()` before service-role access. The public web module exports `submitFeedback` as its public feedback action; `listFeedback` and its call sites are absent. Nine focused dashboard auth test files passed (105 tests), including anonymous and non-admin denial checks and checks that denied requests do not create a service-role client. The service-role client bypasses RLS (`lib/supabase/admin.ts`); the page layout is not treated as an action guard.
- **Impact:** A deployed build with the former missing guards could expose user/contact/feedback data or privileged mutations. This review does not establish which source is deployed or whether historical action IDs are reachable.
- **Fix:** No additional source fix was identified in this scoped recheck. Preserve per-action guards and verify deployed action exposure separately.
- **Mitigation:** Do not rely on a hidden page, client component or layout redirect to protect an action. Keep service-role credentials server-only and add authorization tests for unauthenticated, ordinary-user and admin sessions.
- **False-positive / verification note:** No unguarded privileged dashboard action was found in the current source scan. The test suite uses mocked local boundaries; it does not invoke deployed Server Action IDs or prove framework/runtime reachability. Hosted code and deployment state remain unverified.
- **Confirmed product requirement (2026-10-28):** All privileged actions must be admin-only. Current local source and the focused denial tests support that requirement; deployed enforcement remains unverified.

### SEC-002 — Local budget state and queue are not app-layer encrypted

- **Rule ID:** JS-STORAGE-001 — protect sensitive data stored on device
- **Severity:** Medium
- **Location:** `cediwise-mobile-app/utils/budgetStorage.ts:1-6,68-109,111-125`.
- **Evidence:** The module imports AsyncStorage and serializes full `BudgetState` and `BudgetQueue` JSON with `getItem`/`setItem`. Those records include income sources, transactions and transaction notes (`types/budget.ts`). Native auth tokens are separately stored with SecureStore in `utils/auth.ts:108-128`; that protection does not cover the budget cache.
- **Impact:** Financial records may be exposed through device backup, forensic access, rooted/jailbroken devices or another local compromise, depending on OS and backup configuration.
- **Fix:** Decide the required at-rest threat model, then use an encrypted local database/storage with an OS-backed key and a migration path from existing AsyncStorage data. Minimize sensitive notes retained locally where feasible.
- **Mitigation:** Document logout/account-switch cleanup and device backup policy; do not describe AsyncStorage as encrypted.
- **False-positive / verification note:** This is a missing app-layer protection finding. Platform-level file encryption may reduce exposure but was not evaluated here.

### SEC-003 — HTML rendering sinks require continued input-boundary checks

- **Rule ID:** JS-XSS-001 — do not render untrusted HTML without sanitization
- **Severity:** Low / verification item; no exploitable flow confirmed
- **Location:** `cediwise-dashboard/components/emails/email-composer-dialog.tsx:318-321`; public site JSON-LD in `src/routes/about.tsx:116-127` and `src/routes/__root.tsx:112-117`.
- **Evidence:** The email preview renders `messageBodyHtml` with `dangerouslySetInnerHTML`. The server campaign path imports `sanitize-html` and sanitizes at `lib/actions/emails.ts:84-119,153-185`; the preview state also starts from templates. The public-site JSON-LD payloads shown in source are constants serialized with `JSON.stringify`.
- **Impact:** If an untrusted or unsanitized value reaches an HTML sink, script injection may affect the dashboard/site origin.
- **Fix:** Keep sanitization at the server write boundary and sanitize the exact value before preview as defense in depth; test links/attributes against the allowlist. Keep JSON-LD values static or safely escape script-closing sequences if they become dynamic.
- **Mitigation:** Add a regression case with malicious HTML and monitor future changes to these sinks.
- **False-positive note:** The reviewed JSON-LD values are static and the campaign path includes sanitization; no current exploit was established.

### SEC-004 — SMS import locally enforces raw-message minimization; remote rollout remains unverified

- **Rule ID:** DATA-MIN-001 — minimize retained sensitive personal data
- **Severity:** Medium; **local source/database fix verified; remote exposure and cleanup Needs Validation**.
- **Location:** `cediwise-web-official/server/lib/sms-import/insert.ts`; `supabase/migrations/20261117120000_sms_import_raw_message_minimization.sql`; `supabase/migrations/20261117130000_sms_import_parsed_metadata_minimization.sql`.
- **Evidence (2026-11-17):** The legacy path now parses the message in memory and writes `NULL` for `raw_message` and `sender`; `parsed` retains only `txId`/`reference` for reversal matching. Local database constraints and a trigger enforce those limits. The two forward migrations were applied only to local CediWise Supabase, where preflight found zero import-log rows to scrub. Five SMS API Vitest files passed 80 tests, web TypeScript checking passed, and the scoped pgTAP file passed 7/7 checks. No remote rows, migration state, endpoint deployment, purge schedule, or request/telemetry logging behavior was inspected.
- **Impact:** Raw financial messages can expose counterparties and transaction details for longer than the approved product policy allows if this legacy path and schema are active.
- **Fix status / next step:** Local source and schema enforcement are implemented. Before any remote rollout, separately authorize and apply the migrations, inspect existing rows, and verify the 180-day metadata purge and request/telemetry logging behavior.
- **Mitigation:** Keep Auto-add release-gated; review which existing client paths can still call the legacy endpoint and ensure no body enters request logs or telemetry.
- **Verification boundary:** Legacy insert regression, local migrations and pgTAP checks passed. Remote deployment, existing remote-row cleanup, purge timing and live request logging remain unverified.

## Positive controls observed in source

- Mobile Supabase client validates that its configured public key is publishable/anon and does not fall back to a legacy anon-key environment name (`cediwise-mobile-app/utils/supabase.ts`).
- SMS import validates request shape and identity; webhook credentials are hashed and compared with a timing-safe function (`server/lib/sms-import/auth.ts`, `crypto.ts`).
- **2026-11-17 SMS privacy follow-up:** Android's structured client path does not attach SMS bodies or retry rejected candidate requests as raw SMS. Native queue reads scrub old legacy body fields before UI display or worker upload. The separate legacy endpoint now persists no sender/body, and local constraints enforce that invariant; see SEC-004. Local API and database checks passed. Native background behavior, deployed service and retention remain unverified.
- Push announcement sends use reload-persistent single-user request keys backed by a service-role-only ledger. Deleting campaign history nulls the ledger's campaign reference without deleting its request key, so a delayed retry cannot recreate the campaign and send again; queued/sending deletion is also filtered atomically. Migration execution and runtime behavior remain unverified.
- Paystack webhook code validates the request signature and the billing migrations define applied-charge deduplication.
- SMS import migration defines a 180-day purge function and schedule. Whether that migration/schedule is active remotely remains unknown.
- The current working tree contains `supabase/migrations/20261023083256_secure_public_campaign_access.sql`, which enables RLS and narrows table/function grants for app versions and email/SMS campaign data. This is only local migration evidence; the active project's migration history and grants were not queried.
- No secret values are included in this report. Server-side environment access alone does not prove correct production secret configuration.

## Required follow-up verification

1. Invoke each privileged dashboard action using no session, a signed-in non-admin and an admin; confirm rejection/allow behavior.
2. Inspect current deployed headers, Supabase RLS policies, storage buckets, Edge Function verification settings and cron jobs.
3. Review device backup settings and determine whether encrypted local finance storage is a product requirement.
4. Re-scan new HTML sinks and confirm user-controlled values are sanitized at their final rendering boundary.
