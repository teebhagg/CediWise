# System overview

**Last reviewed:** 2026-12-06
**Review type:** Focused source-ownership update and local admin preview check for the tax-source flow. The in-app dashboard reached the local Edge Function, which failed DNS resolution for an official source host. No standalone Deno build, PDF extraction, hosted database check, provider call, native app build, or deployment check was performed for this update. Earlier evidence below remains from the 2026-11-29 review.

## Evidence labels

- **Verified** — directly present in reviewed source, package manifests, or migrations. This does not prove the source is deployed or executing successfully.
- **Inferred** — a risk or architectural property inferred from code structure; impact has not been measured.
- **Needs Validation** — requires a test run, device/browser exercise, security probe, official rule check, or deployment-side evidence.

## Product shape

**Verified:** CediWise is a monorepo with three application surfaces and one shared Supabase backend. The app projects have separate package manifests and lockfiles; the root package manifest has no app scripts. The root README also identifies lesson content, scripts, assets, legacy SQL, and CI workflows as supporting material.

```mermaid
flowchart LR
  M[Expo mobile app] -->|session and RLS| DB[(Supabase Auth and Postgres)]
  M -->|authenticated requests| EF[Supabase Edge Functions]
  M -->|MoMo import| N[Nitro server API]
  W[Public TanStack Start site] -->|server functions and REST| DB
  N -->|server-side client| DB
  D[Next.js admin dashboard] -->|SSR session and server actions| DB
  D -->|admin-guarded server-to-server source preview| EF
  EF -->|AI| G[Groq]
  EF -->|billing| P[Paystack]
  EF -->|push| X[Expo push]
  N -->|newsletter| R[Resend]
  D -->|campaigns| A[AgooSMS and email provider]
```

**Needs Validation:** The diagram describes source-level wiring. It does not confirm remote migrations, Edge Function versions, secrets, scheduled jobs, provider credentials, or deployed app versions.

## Runtime applications

| Surface | Source location | Declared stack | Main responsibility |
| --- | --- | --- | --- |
| Mobile | cediwise-mobile-app/ | Expo ~54.0.33, React Native 0.81.5, React 19.1.0, Expo Router ~6.0.23, Zustand ^5, Supabase JS ^2.93.2 | Budgeting and personal finance, SME ledger, learning, AI, MoMo import, subscriptions, notifications |
| Public web | cediwise-web-official/ | TanStack Start ^1.132.0, Vite ^7.1.7, React ^19.2.0, Nitro, Supabase JS ^2.110.0 | Marketing/product pages, salary tools, feedback, newsletter, changelog, downloads, server APIs |
| Admin | cediwise-dashboard/ | Next.js 16.1.6, React 19.2.3, Supabase SSR ^0.8.0 and Supabase JS ^2.97.0 | User support, analytics, learning content, tax settings, subscriptions, reviewed push announcements, email/SMS campaigns |
| Backend | supabase/ | Postgres migrations, Supabase Auth, RLS, Deno Edge Functions | Shared persistence, identity, privileged operations, AI, billing, notification audience snapshots and delivery outcomes, account deletion |

**Verified:** Each app has its own package.json and package-lock.json. The root package.json contains no scripts or dependencies. Commands and CI checks are app-specific.

**Verified:** The checked-in web manifest declares Next.js, but no next/ imports were found in cediwise-web-official/src or server. The website uses both framer-motion and motion/react, and both Hugeicons and lucide-react in source. This is dependency-family duplication, not a measured bundle problem. See Technical Debt.

## Main runtime relationships

### Mobile app

- Expo Router defines the app entry, tab navigation, auth/onboarding screens, and feature routes under cediwise-mobile-app/app/.
- RootLayout composes error boundaries, gesture/keyboard/safe-area providers, Paystack, auth, tier, tour, triggers, analytics, notifications, update checks, and session bootstrap. See cediwise-mobile-app/app/_layout.tsx and contexts/.
- Zustand stores own budget, SME, debt, recurring expense, vault, cash-flow, literacy progress, notification, AI, profile-vitals, and SMS-tracking state. Hooks connect routes to stores and persistence.
- Remote configuration paths in the mobile client include the plan catalog, dated tax rules, staged feature flags, versioned literacy quiz/glossary content, and update policy. Cache and fallback behavior is specific to each data class; source presence does not prove hosted availability.
- Native integrations include Firebase auth/analytics, Google and Apple sign-in, notification APIs, SMS permissions/reader/receiver and encrypted Android queue, plus the Paystack WebView. The current EAS development, preview and production profiles set `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT=false`; `utils/featureFlags.ts` treats this as a hard kill switch. Configured builds therefore disable Android Auto-add at source level. The installed artifact and native permission behavior still require build/device validation.

### Public web

- TanStack Router file routes are under cediwise-web-official/src/routes/.
- TanStack server functions live under src/serverFns/. Nitro endpoints and server-side helpers live under server/.
- Public routes are not part of an authenticated account portal. Server functions that use service-role credentials must enforce the intended public/admin authorization contract independently.

### Admin dashboard

- Next App Router pages live under cediwise-dashboard/app/(auth)/ and app/(dashboard)/.
- The dashboard layout checks the signed-in user and admin membership before rendering dashboard pages.
- cediwise-dashboard/lib/supabase/admin.ts creates a service-role client that bypasses RLS. Authorization must therefore be enforced in each exported privileged Server Action, not only by the page layout. Tax-config, literacy-content, app-version and feature-flag actions include admin checks in current source; other action modules still have guards to review. See Technical Debt.

**Verified in local source, not deployed:** The push announcements route supports all-user broadcasts and gated manual/filter groups. A short-lived server preview snapshots active eligible device intents; expired previews are disabled in the UI; a recipient relation supports group inbox visibility under RLS; the Edge Function records accepted, rejected, skipped and unknown provider outcomes. Single-user push keys survive page reloads in tab session storage and a restricted idempotency ledger prevents replay after campaign deletion. The mobile inbox distinguishes errors from an empty state, paginates older campaigns, and retries failed pages at the same offsets. Campaign deletion is blocked while queued or sending, including an atomic server-side status predicate. The selected-group gate is `ENABLE_TARGETED_ADMIN_PUSH` plus `TARGETED_ADMIN_PUSH_MIN_APP_VERSION` and must remain off until a compatible mobile build and database/function verification pass. See `docs/features/admin-communications/CURRENT_STATE.md`.

### Supabase

- Ordered schema changes are in supabase/migrations/. Supabase function code is in supabase/functions/; shared plans, AI context, billing helpers, and prompt logic are in _shared/.
- **Verified in local source, not deployed:** The `tax-source-preview` Edge Function owns the fixed-source GRA/SSNIT fetch and parse flow, including bounded PDF extraction. The dashboard admin action invokes it server-to-server with the service-role key after its admin guard; only the returned preview reaches the browser. Parser/source changes can ship by deploying this function without rebuilding the dashboard after the initial dashboard caller is deployed.
- **Verified:** Edge Function source includes AI, billing catalog/subscription, cash flow, account deletion, reminders, announcements and other operations.
- **Verified locally:** server-owned subscription bootstrap/downgrade and mobile plan catalog functions are present; `ai-chat` uses atomic service-role quota reservation routines. Local tests do not establish provider or hosted behavior.
- **Needs Validation:** A local migration, cron declaration, or function file does not establish remote deployment or successful runtime behavior.

## Authentication, authorization, and data

- **Verified:** Mobile sign-in code supports Firebase phone OTP followed by a Supabase session exchange, Google sign-in, and Apple sign-in. Session tokens are stored through SecureStore on native and AsyncStorage on web in cediwise-mobile-app/utils/auth.ts. The Supabase client sets persistSession false and uses public-key validation in utils/supabase.ts.
- **Verified:** Phone sign-in invokes an Edge Function named auth-phone-firebase, but no implementation for that function was found in the local repository. **Needs Validation:** locate the maintained source and verify the deployed contract.
- **Verified:** Logout stops and clears native MoMo capture, deactivates the registered push token, clears auth data, resets user stores, and returns to the auth route. See contexts/AuthContext.tsx and utils/resetStoresOnLogout.ts.
- **Verified:** User-owned data tables have RLS and owner policies in the migration snapshot, and clients use a user session for direct table access.
- **Inferred:** Server-side service-role paths form a separate trust tier. The dashboard and some public-site functions can bypass RLS, so action-level identity and input checks are security-critical.
- **Needs Validation:** Remote RLS, dashboard action reachability, OAuth/Firebase project settings, production feature flags, auth refresh behavior, and account-deletion completion were not exercised.

## External systems

| Integration | Source-level role | Evidence boundary |
| --- | --- | --- |
| Supabase | Auth, Postgres/RLS, RPCs, Edge Functions | Local URLs/keys and deployment state not inspected |
| Firebase | Mobile phone auth and analytics | Native build and Firebase project configuration not validated |
| Google / Apple | Mobile identity providers | Provider-console settings and real-device flows not validated |
| Paystack | Card and mobile-money checkout, transaction verification, webhook | Source contains request and signature logic; provider credentials and webhook delivery not tested |
| Groq | AI chat, analysis, suggestions, nudges | Source reads server-side settings; model selection and live responses not verified |
| Expo Push | Mobile push delivery | Token registration and sender code exist; delivery and cron configuration not verified |
| Resend | Newsletter and email campaign delivery | Source calls provider APIs; account configuration and delivery not verified |
| AgooSMS | Dashboard SMS campaigns | Source calls the provider; credentials, sender approval, and delivery not verified |
| Google Directory API | Public beta-group signup | Source validates name/email and calls the admin directory API; anti-abuse controls and account configuration not validated |
| PostHog / Sentry | Mobile product analytics and crash reporting | SDK wiring exists; production project and data delivery not inspected |

No secret values were read or included in this knowledge base.

## Offline and runtime limitations

- **Verified:** Budget and SME stores persist user-keyed snapshots and mutation queues locally. Budget sync uses the user Supabase session and RLS; SME uses a separate queue/sync implementation.
- **Verified in local source:** Budget hydration retains the active cycle plus the prior 90 local calendar dates and uses revision-bound history/aggregate APIs. The Expenses screen pages all matching online records on demand. A revision-locked Vault writer recomputes cycle spend before accepting rollover deposits. Migration application, RLS/runtime behavior, device behavior and performance measurements remain unverified.
- **Verified:** Literacy metadata can fall back to bundled lessons when remote loading fails. Lesson progress is written to Supabase and is not handled by the same offline mutation queue.
- **Inferred:** Offline guarantees differ by feature. A local cache or offline budget queue should not be treated as a global offline contract.
- **Needs Validation:** Restart/recovery behavior, multiple-device conflicts, account switching, queue retry behavior under flaky networks, and offline feature parity require device testing.

## Review limits

- The working tree was already dirty, including application source and untracked files. This analysis records the inspected working tree as it existed on 2026-10-27; it is not a review of a clean commit.
- The requested architecture/feature documents and the audit pages were updated with the follow-up evidence. The current audit run is summarized in docs/audits/FULL_SCALE_AUDIT.md.
- Unit suites, lint, and TypeScript checks were run during the follow-up audit. Results are recorded in docs/audits/FULL_SCALE_AUDIT.md and docs/audits/TEST_COVERAGE.md. No build, database command, browser/device check, security probe, external API call, or deployment operation was run.
- Current tax/VAT correctness, Android SMS policy, production privacy retention, and live subscription behavior are outside the evidence available from local source alone.

## Recommended audit order

1. Probe and close privileged Server Action authorization gaps, including user/contact data paths.
2. Verify budget hydration completeness and offline write/recovery behavior with more than 500 transactions.
3. Validate and unify tax/VAT parameters against current official Ghana sources.
4. Confirm local financial-data protection, RLS, SMS retention schedule, and native permission behavior.
5. Compare the current mobile/web type and lint failures with a clean baseline; add missing action-authorization, database/RLS/RPC, webhook/idempotency and provider contract coverage, then record device/browser and accessibility results.
6. Measure cold-start time, budget hydration, user-list latency, and bundle composition before performance changes.

