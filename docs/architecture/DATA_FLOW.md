# Data flow

**Last reviewed:** 2026-11-29
**Scope:** Static paths in the current working tree. No requests were sent to deployed services and no app was launched.

## High-level movement

```mermaid
flowchart LR
  U[User action] --> UI[Expo route or web page]
  UI --> H[Hook, server function, or action]
  H --> S[Zustand/local state]
  S --> L[AsyncStorage and local mutation queue]
  H -->|signed-in user client| DB[(Supabase Postgres with RLS)]
  H -->|authenticated request| EF[Supabase Edge Function]
  N[Android native SMS queue] --> H
  EF --> DB
  EF --> X[Groq, Paystack, Expo Push]
  W[Public website server] --> DB
  W --> Y[Resend or Google Directory]
  A[Dashboard Server Action] -->|service role bypasses RLS| DB
```

**Verified:** The client request, local-state, and backend adapters are split across apps and modules. **Needs Validation:** Network, provider, RLS, function authorization and deployment behavior must be checked against the running project.

## Authentication and session lifecycle

1. The mobile root route at cediwise-mobile-app/app/index.tsx asks utils/auth.ts for locally stored auth data and refreshes it when needed. Native token data is persisted with Expo SecureStore; web uses AsyncStorage. The Supabase client has persistSession false and the app manages the durable session itself.
2. Phone login verifies a Firebase OTP, gets a Firebase ID token, invokes the Supabase Edge Function named auth-phone-firebase, consumes a returned Supabase token hash with verifyOtp, then persists the resulting session. The local repository contains the mobile invocation but **no matching auth-phone-firebase function source** under supabase/functions or elsewhere in the searched working tree.
3. Google and Apple sign-in use platform-specific flows in utils/auth.ts. On success, the auth helper stores the Supabase session and AuthContext refreshes user state.
4. AuthContext listens for auth changes and app foregrounding. Logout stops and clears native MoMo capture, deactivates the current push token, clears auth data, resets per-user stores, and navigates to auth.
5. **Needs Validation:** Find and review the phone-auth function source or its maintained external repository, then test OTP, refresh, expired-token, logout, and account-switch behavior on supported builds.

Primary paths: cediwise-mobile-app/app/index.tsx, app/auth/, contexts/AuthContext.tsx, utils/auth.ts, utils/authRouting.ts, utils/supabase.ts, utils/resetStoresOnLogout.ts.

## Budget transaction: validate, save, sync

1. The user enters an expense through BudgetTransactionModal or BatchTransactionModal. The single-entry modal rejects missing, non-finite, or non-positive amounts and requires a category before invoking its submit callback.
2. hooks/useBudget.ts checks for a user and a cycle, creates a transaction with a UUID, and clamps the amount to a non-negative number. It writes an optimistic transaction to the budget Zustand state and persists the state through budgetStorage before enqueueing the remote mutation.
3. The hook logs the activity and calls enqueueAndTry. The mutation is serialized to the user-keyed AsyncStorage queue, then attempted immediately against budget_transactions.
4. budgetSync.ts checks UUID-shaped identifiers for operations that need them, maps each mutation kind to its Supabase table operation, and applies user_id filters on updates/deletes. RLS in the declared migrations supplies a second owner check.
5. A successful mutation is removed from the queue. A failed mutation remains with retry count, last attempt and lastError; manual/foreground sync can retry it. The route can show pending-sync state while local data remains visible.
6. Remote hydration checks the history revision, loads the active-cycle-plus-90-day retained window, and resumes older pages in the background. The transaction cache and aggregate freshness are revision-bound; pending aggregate-affecting writes keep derived totals unavailable.
7. `app/(tabs)/(home,budget,learn,business)/expenses.tsx` calls `utils/expenseHistory.ts` for revision-bound keyset pages, literal note/current-category search, bucket/month filters, and month choices/totals. Paged rows resolve current category names from the same revision's setup response. Pending local transaction mutations overlay displayed rows; they make month totals unavailable until the queue settles, then a fresh query runs.
8. Rollover preview/backfill reads exact cycle totals. `insert_budget_rollover_deposit` locks the owner's revision row, recomputes transaction spend for the source cycle, checks the requested amount, and inserts under the existing per-user/per-cycle uniqueness constraint. The migration is source only; no database application or runtime claim is implied.

Primary paths: cediwise-mobile-app/components/BudgetTransactionModal.tsx, components/BatchTransactionModal.tsx, app/(tabs)/(home,budget,learn,business)/expenses.tsx, hooks/useBudget.ts, stores/budgetStore.ts, utils/budgetStorage.ts, utils/budgetSync.ts, utils/budgetHydrate.ts.

**Inferred risk:** The transaction screen can show local pending data before remote acknowledgment. Month totals are explicitly unavailable while history-affecting writes are queued. Device-level behavior and status comprehension were not tested.

## SME ledger transaction

1. SME routes gather transaction type, amount, category, date, payment method, and VAT choice; batch entry can retain draft rows locally.
2. smeLedgerStore calculates VAT, creates a transaction, enqueues an SME mutation, updates the local transaction list, and saves a user-keyed AsyncStorage snapshot.
3. addTransaction attempts the queued write immediately through smeSync.ts. Failed mutations stay in the SME queue for retry and are surfaced through the hook's sync/error state.
4. The server rows are sme_profiles, sme_categories and sme_transactions. User ownership is enforced by the session and declared RLS policies.
5. **Needs Validation:** Verify tax assumptions, VAT registration thresholds, duplicate/batch recovery, and queue behavior against official Ghana rules and real devices.

Primary paths: cediwise-mobile-app/app/(sme)/, hooks/useSmeLedger.ts, stores/smeLedgerStore.ts, utils/smeStorage.ts, utils/smeSync.ts, utils/vatEngine.ts.

## MoMo/SMS import

1. The user starts a scan or import from app/(tabs)/(home,budget,learn,business)/profile/import-sms.tsx. Android code requests SMS permissions, filters known Ghana MoMo senders and creates candidates. Manual scan/review and a separate live-capture flag are represented in the source. All current EAS profiles set `EXPO_PUBLIC_MOMO_SMS_LIVE_IMPORT=false`, and cediwise-mobile-app/utils/featureFlags.ts makes that a hard kill switch; live Auto-add is disabled in those configured builds. Manual/history import remains present in source. Android native capture stores queued work using encrypted preferences; iOS parses repeated URL fields supplied by a Shortcut handoff. **Confirmed product scope:** Android Auto-add after release gates pass; iOS user-triggered Shortcuts/manual import only.
2. hooks/useSmsImport.ts applies scan windows, provider settings, category/review rules, and submits raw messages or structured candidates through services/smsImportClient.ts.
3. cediwise-web-official/server/api/v1/sms-import.post.ts rejects non-POST requests, parses the request with a Zod schema, then authenticates either a Supabase JWT or a per-user webhook credential. Webhook credentials are stored as hashes and checked with a constant-time comparison.
4. Server import code classifies messages/candidates, handles unsupported/low-confidence/reversal/duplicate cases, requires a valid active budget cycle, and writes with a server-side admin client or the structured import RPC. The SQL RPC has service_role-only execution and includes idempotency/retry support.
5. A successful transaction is linked to the import audit row and then mobile budget state is hydrated. Errors map to 400/401/422/503 responses or per-item retryable/review states. The migration declares a 180-day import-log purge.
6. **Needs Validation:** Android/iOS permissions and Shortcut use, WorkManager delivery, opt-out/logout cleanup, policy acceptance, HMAC configuration, merged manifest, migration/RPC state, and scheduled retention are not proven by source.

**Local privacy invariant (2026-11-17):** the legacy raw-message insert now parses in memory and stores neither sender nor body; only `txId`/`reference` remain in `parsed` for reversal matching. A local database trigger and validated constraints enforce the same metadata limits for structured and legacy rows. The two forward migrations were applied only to local CediWise Supabase, where zero rows needed scrubbing. This does not mean the request body never leaves the device: the legacy API path still receives message content for parsing. Request/telemetry log retention, remote schema/data and the 180-day purge activation are unverified; Auto-add remains release-gated.

**Verified current-working-tree extension:** Android Auto-add runs a foreground catch-up when the app resumes. It requires the feature flag, stored opt-in, listener preference, and both SMS permissions. The first catch-up looks back 30 minutes; later catch-ups use the last watermark minus a one-minute overlap, capped at two hours. Low-confidence, unknown, unresolved P2P, and unresolved reversal candidates are saved to the native review queue. A successful catch-up advances its watermark only when there are no failed or retryable results. See cediwise-mobile-app/hooks/useSmsImport.ts, utils/momoLiveCatchUpWindow.ts, utils/momoLiveCatchUpStorage.ts, and services/androidMoMoQueue.ts.

**Verified source configuration; artifact Needs Validation:** cediwise-mobile-app/eas.json sets the live-import flag to false for development, preview, and production profiles. cediwise-mobile-app/utils/featureFlags.ts returns false before checking a local override when that environment gate is disabled. Product intent is to offer Android Auto-add after release gates pass. Validate those gates and inspect an installed build before treating Auto-add as available to users.

**Inferred limitation:** The mobile client groups structured candidates and raw SMS into separate arrays, and the server processes candidates before raw messages. The current caller consumes batch totals rather than mapping each response back to an input row, but per-item response order is not a stable input-order contract. Preserve correlation IDs before adding item-level UI or retry mapping.

Primary paths: cediwise-mobile-app/hooks/useSmsImport.ts, services/androidSmsPermissions.ts, services/androidSmsReader.ts, services/androidSmsListener.ts, services/androidMoMoQueue.ts, services/iosMomoHistoryHandoff.ts, services/smsImportClient.ts, cediwise-web-official/server/api/v1/sms-import.post.ts, server/lib/sms-import/, supabase/migrations/20260705120000_sms_webhook_import.sql, 20260919170000_momo_structured_import_integrity.sql, 20261023083353_sms_import_retry_idempotency.sql.

## Tax and salary calculations

1. Mobile salary and primary budget income calculations call utils/ghanaTax.ts with the config exposed by utils/taxSync.ts.
2. The active Ghana `tax_config` row contains PAYE/SSNIT/NHIF inputs and source, version, effective date and validation metadata. The mobile salary calculator rejects malformed, future-effective or unprovenanced rows; it persists accepted server rules and uses the last validated server rule offline without age expiry until a newer valid row is fetched. A first-run offline install can use the labeled bundled fallback.
3. The mobile salary calculator shows whether rules are server, cached or bundled and displays available version/date metadata. Focused tests cover provenance, future dates and indefinite offline use; device behavior is not verified.
4. **Still separate:** budget/vitals consumers do not all suppress estimates based on the same provenance contract; the literacy calculator, public web calculator and SME VAT engine remain separate implementations. The checked-in PAYE fallback tables were updated to GRA's resident schedule effective 2026-09-01, but full consumer parity and rendered output are not verified.
5. The inspected local 2026 tax row matches GRA's resident bands and retains the existing local 5.5% employee SSNIT rate and GHS 69,000 cap. GRA's 2026 VAT notice states an effective rate of 20%; this does not validate every VAT branch, service threshold, exemption, or employer-specific treatment. See `docs/features/salary-and-tax/CURRENT_STATE.md` and `docs/features/server-managed-mobile-configuration/LOCAL_EXECUTION.md` for source links and limits.

Primary paths: cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/salary-calculator.tsx, utils/taxSync.ts, utils/ghanaTax.ts, utils/incomeCalculations.ts, calculators/paye-ssnit.ts, app/(tabs)/(home,budget,learn,business)/literacy/calculator/[calcId].tsx, cediwise-web-official/src/lib/ghanaTax.ts, cediwise-mobile-app/utils/vatEngine.ts.

## AI chat and guidance

1. Chat UI creates a session and calls hooks/aiChatTransport.ts. It streams a chat turn, reports transport/HTTP errors to the UI, and stores chat history/usage using user-scoped Supabase queries.
2. ai-chat validates the bearer token with Supabase Auth before reading user context. It loads subscription tier, daily usage, chat history, profile/budget context, and sends the request to Groq with server-side settings.
3. The Edge Function reserves daily usage atomically through service-role-only database functions before provider work, then marks completion or releases a failed reservation. It records assistant/user history and may update AI context. AI analysis, profile suggestions, budget nudges, cycle analysis and rebalancing use separate named functions and schemas.
4. Structured AI actions are parsed in the client and applied through existing budget/debt callbacks. The model does not write those client records directly.
5. **Needs Validation:** Per-function auth, quotas, timeouts, fallback model, provider responses and data-retention settings differ and were not live-tested.

Primary paths: cediwise-mobile-app/components/features/ai/, hooks/aiChatTransport.ts, hooks/useAIBudgetAnalysis.ts, hooks/useAISuggestions.ts, stores/aiChatShellStore.ts, supabase/functions/ai-chat/index.ts, supabase/functions/ai-* and supabase/functions/_shared/ai/.

## Subscription checkout

1. Upgrade, subscription-details and SME upsell screens load display prices from `billing-plan-catalog`; they use bundled values when the catalog is unavailable or invalid. The upgrade screen selects a tier and cadence and calls `billing-upgrade-quote`; a deferred cadence change can call billing-schedule-cadence.
2. Before opening a payment modal, mobile verifies that the fresh quote names the selected plan and has a valid amount. The server calculates the charge; the catalog is display data only.
3. The screen initializes the Paystack WebView/provider with a public key and a per-attempt reference. On the success callback it refreshes or reconciles the subscription view; cancellation and verification failures have UI paths.
4. The server-side Paystack functions authenticate the user for initiation/status operations. The webhook validates x-paystack-signature before using the service-role client to update subscription state.
5. paystack_applied_charges and webhook logic provide deduplication; subscription triggers mirror tier/status to the profile and append activity records.
6. Separate paystack-momo-charge and paystack-momo-status functions exist in source. The inspected upgrade route primarily wires the Paystack WebView plus quote/schedule functions; confirm which provider flow is active in each release.
7. **Needs Validation:** Paystack keys, production plan codes, webhook registration/events, renewal schedules, function deployments, charge/refund reconciliation, and real card/MoMo results.

The local implementation also bootstraps trials and schedules downgrades through authenticated billing Edge Functions. Local DB grants restrict subscription clients to own-row reads. Do not promote the policy until old write-capable app builds are retired; provider and hosted behavior remain unverified.

Primary paths: cediwise-mobile-app/app/upgrade.tsx, app/subscription.tsx, utils/subscriptionReconciliation.ts, supabase/functions/paystack-initiate/index.ts, paystack-momo-charge/index.ts, paystack-momo-status/index.ts, paystack-webhook/index.ts, billing-upgrade-quote/index.ts, _shared/plans.ts, migrations/20260422171000_subscription_billing_v2.sql and 20260424120000_billing_webhook_dedupe_realtime_auto_downgrade.sql.

## Literacy and support capture

- lessonsStore queries Supabase lessons and falls back to bundled lesson definitions/content on error or empty results. Versioned quiz and glossary tables expose published rows; the mobile client validates records, stores last-known-good content and merges overrides with bundled entries. Existing admins can publish through guarded dashboard actions; authenticated publication was not exercised. ProgressStore behavior and queue details are tracked separately in the financial-literacy feature record.
- The website feedback form validates required fields in the browser and on the server with Zod; submitFeedback inserts through a server-side service-role call and returns a user-facing error on failure.
- The same public website server-function module exports listFeedback, which selects feedback text and email through a service-role REST call without an admin check. It was not called by the inspected public route; whether the server function is registered/reachable in a deployed build needs validation.
- Newsletter input is schema-validated, persisted to newsletter_subscribers, and a welcome message is sent through Resend. Unsubscribe uses a signed token.

Primary paths: cediwise-mobile-app/stores/lessonsStore.ts, stores/progressStore.ts, cediwise-web-official/src/routes/feedback.tsx, src/serverFns/feedback.functions.ts, src/serverFns/newsletter.functions.ts, server/lib/newsletter.ts.

## Notifications and dashboard actions

- Mobile push registration stores device tokens in push_devices. Announcement inbox rows/read receipts use announcement_campaigns and user_announcement_reads; the selected-group inbox path joins announcement_campaign_recipients and relies on own-user RLS. Local reminders and scheduled reminder generation use separate modules/functions.
- Push campaign admins search users, preview an all/manual/one-time-filter audience, and confirm a short-lived snapshot. The server action invokes create_announcement_campaign_snapshot, which persists group membership and per-device delivery intents; raw filter text is not stored on recipient-readable campaign rows. A service-role-only idempotency ledger retains request keys and digests after campaign deletion, so an uncertain retry cannot create a replacement send. `send-announcement` rechecks device activity and minimum app version before bounded Expo batches, then records provider outcomes. Single-user sends use content-bound keys persisted in tab session storage for reload-safe recovery. Reports omit raw tokens/provider payloads, and only pending intents can be resumed. Deletion filters out queued and sending campaigns atomically to protect in-progress batches.
- The Updates inbox merges broadcast, legacy single-user and selected-group entries, distinguishes fetch errors from an empty result, and paginates beyond the first 50 rows. Older-page retries retain their offsets, read-receipt queries are bounded to visible campaign IDs, and refresh failures preserve same-account cached entries.
- The admin layout checks identity and admin membership when rendering a page. Push announcement Server Actions now repeat the admin check before service-role reads/writes. Other dashboard action modules still need individual review; the layout must not be treated as an action’s security gate.
- Email and SMS campaigns create campaign/recipient records in dashboard actions, then call provider APIs or Edge Function senders. AgooSMS and email delivery credentials remain server-side in source.
- Customer replies, bounces and complaints arrive at the `resend-webhook` Edge Function, which verifies the provider signature and writes through service-role-only database functions. Source only; not deployed as of 2026-12-31.

Primary paths: cediwise-mobile-app/services/notifications.ts, stores/notificationsStore.ts, supabase/migrations/20261029175915_admin_announcement_group_targets.sql, supabase/functions/send-announcement/index.ts, supabase/functions/_shared/announcement-delivery.ts, generate-reminders/index.ts, cediwise-dashboard/app/(dashboard)/announcements/, lib/actions/announcements.ts, lib/announcements/, cediwise-dashboard/lib/supabase/admin.ts.

## Offline and error behavior

| Domain | Offline/local behavior | Error behavior observed |
| --- | --- | --- |
| Budget | User-keyed bounded history snapshot and mutation queue; online Expenses ledger uses revision-bound pages | Failed remote mutations remain queued with retry metadata; pending history writes make full month totals unavailable; restart/device behavior remains unverified |
| SME | Separate user-keyed snapshot and mutation queue | Sync helper returns failure; hook exposes error/sync state; per-item batch failures are counted/reported |
| Literacy content | Bundled fallback lessons can render without a successful remote lesson query | Error is kept in store while fallback content is used |
| Literacy progress | Supabase-only upsert/read path | Failed load becomes empty progress; failed save returns false; no common offline queue found |
| Auth | SecureStore on native and explicit token refresh | Expired/invalid refresh paths are classified; UI routes to auth/onboarding on session failure |
| SMS import | Native encrypted queue and retry/review statuses | Server returns structured invalid/auth/no-cycle/service errors; batch items can remain retryable |
| Notifications, billing | Remote/provider-backed state | UI-specific errors and retry/reconciliation paths; no offline guarantee established |


