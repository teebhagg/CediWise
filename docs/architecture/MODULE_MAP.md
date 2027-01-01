# Module map

**Last reviewed:** 2026-11-29  
**Scope:** Source ownership and data contracts in the current working tree. “Verified” means a module or route exists; it does not mean the path has been exercised or deployed.

## Repository layout

| Path | Role |
| --- | --- |
| cediwise-mobile-app/ | Expo React Native application; its app routes, hooks, stores, native code, and package toolchain are independent |
| cediwise-web-official/ | TanStack Start/Vite public site, Nitro server routes, and public server functions |
| cediwise-dashboard/ | Next.js administration UI and privileged server actions |
| supabase/ | Canonical local migration and Edge Function source |
| content/ and scripts/ | Lesson source material, seeds, and repository-level operations |
| legacy/ | Archived SQL and historical material; not current migration input |
| motion-videos/ and cediwise-onboarding-demos/ | **Verified:** media/composition/design workspaces, not separate package-backed runtime apps in the inspected tree |

## Mobile app modules

| Module area | Main paths | Interface and ownership |
| --- | --- | --- |
| Navigation and startup | cediwise-mobile-app/app/_layout.tsx; app/(tabs)/_layout.tsx; app/index.tsx; app/auth/ | Expo Router routes, startup/session restoration, global provider composition, authenticated route selection |
| Auth and session | contexts/AuthContext.tsx; utils/auth.ts; utils/authRouting.ts; utils/supabase.ts; hooks/useAuth.ts; hooks/useAuthRefresh.ts | Firebase/Supabase sign-in and refresh, SecureStore session persistence on native, logout cleanup, public Supabase client configuration |
| Global account setup | contexts/TourContext.tsx; contexts/TierContext.tsx; contexts/TriggerContext.tsx; contexts/UpdateCheckContext.tsx; hooks/useProfileVitals.ts; hooks/useBudgetPreferenceBootstrap.ts | Tour state, tier lookup, trigger/bootstrap orchestration, app-version/update checks, personalized setup |
| Mobile configuration | utils/taxSync.ts; utils/featureFlags.ts; utils/literacyContent.ts; services/versionUpdatePolicy.ts | Dated tax rules, staged remote flags, remote quiz/glossary overlays with bundled fallback, and minimum-supported-version policy |
| Budget domain | app/(tabs)/(budget)/index.tsx; app/budget/; components/features/budget/; hooks/useBudget.ts; stores/budgetStore.ts | Budget screen, cycle/category/income/transaction operations, local Zustand state, derived budget state |
| Budget persistence and sync | utils/budgetStorage.ts; utils/budgetSync.ts; utils/budgetHydrate.ts; utils/budgetHistoryApi.ts; utils/budgetAggregateApi.ts; utils/expenseHistory.ts; utils/budgetRecalc.ts; utils/budgetReconcile.ts; types/budget.ts | AsyncStorage state/queue, bounded hydration, revision-bound history and aggregates, paged Expenses queries, remote mutation dispatch, recomputation, typed budget domain |
| Salary and deductions | app/(tabs)/(home,budget,learn,business)/salary-calculator.tsx; utils/taxSync.ts; utils/ghanaTax.ts; utils/incomeCalculations.ts; calculators/paye-ssnit.ts | Primary calculator and income deduction logic; education calculator has a separate static model |
| Personal finance records | app/(tabs)/(home,budget,learn,business)/expenses.tsx; app/(tabs)/(home,budget,learn,business)/recurring-expenses.tsx; app/(tabs)/(home,budget,learn,business)/debt-dashboard.tsx; app/debt/; app/(tabs)/(home,budget,learn,business)/vault.tsx; app/(tabs)/(home,budget,learn,business)/budget/cash-flow.tsx; stores/debtStore.ts; stores/recurringExpensesStore.ts; stores/vaultStore.ts; stores/cashFlowStore.ts; hooks/useDebts.ts; hooks/useRecurringExpenses.ts | Expense history, recurring expenses, debt/payments, savings/vault, cash balance and forecasts |
| SME ledger | app/(tabs)/(business)/index.tsx; app/(sme)/; hooks/useSmeLedger.ts; stores/smeLedgerStore.ts; utils/smeStorage.ts; utils/smeSync.ts; utils/vatEngine.ts; types/sme.ts | Business setup, categories, single/batch transactions, VAT estimates, local state/queue and remote writes |
| Literacy | app/(tabs)/(learn)/index.tsx; app/(tabs)/(home,budget,learn,business)/literacy/; calculators/; hooks/useLessons.ts; hooks/useProgress.ts; hooks/useLiteracyContent.ts; stores/lessonsStore.ts; stores/progressStore.ts; utils/literacyContent.ts; content/; constants/lessons.ts | Lesson/module navigation, versioned remote quizzes/glossary with cached and bundled fallback, calculators, remote progress and feedback |
| AI | app/ai-chat.tsx; app/budget/ai-chat.tsx; app/debt/ai-chat.tsx; components/features/ai/; hooks/aiChatTransport.ts; hooks/useAIBudgetAnalysis.ts; hooks/useAISuggestions.ts; stores/ai* | Chat, budget/debt context, streaming transport, stored sessions, usage lookup and actions accepted into budget/debt state |
| MoMo import | app/(tabs)/(home,budget,learn,business)/profile/import-sms.tsx; hooks/useSmsImport.ts; services/androidSms*.ts; services/androidMoMoQueue.ts; services/iosMomoHistoryHandoff.ts; services/smsImportClient.ts; native/momo-sms/ | Permission flow, manual review/import, Android listener/queue, iOS Shortcut handoff parsing, API submission and result states. Current EAS profiles disable live Auto-add through a hard environment gate; see `eas.json` and `utils/featureFlags.ts`. |
| Notifications | app/notifications/; services/notifications.ts; services/notificationMessages.ts; stores/notificationsStore.ts; services/reminderScheduleLogic.ts | Push permission/token lifecycle, paginated broadcast/single/group announcement inbox with offset-preserving page retry, read state and fetch recovery, local notification handling |
| Profile and support | app/(tabs)/(home,budget,learn,business)/profile/; app/(tabs)/(home,budget,learn,business)/feedback.tsx; app/privacy.tsx; app/terms.tsx; app/(tabs)/(home,budget,learn,business)/queue/; app/onboarding*.tsx | Profile editing, feedback, legal content, pending sync view, onboarding and demos |
| Billing | app/upgrade.tsx; app/subscription.tsx; hooks/useMobilePlanCatalog.ts; utils/paystackCheckoutRecovery.ts; contexts/TierContext.tsx; utils/subscriptionReconciliation.ts; utils/tierGate.ts | Indefinitely cached server catalog with freshness-gated checkout, quote/confirmation UI, provider checkout recovery, status reconciliation and entitlement gating |

### Mobile state ownership

| State module | Persistence/remote adapter | Representative database records |
| --- | --- | --- |
| budgetStore | budgetStorage AsyncStorage shared outbox (`budget` domain); budgetSync Supabase adapter; budgetHydrate remote queries | profiles, income_sources, budget_cycles, budget_categories, budget_transactions |
| smeLedgerStore | smeStorage AsyncStorage; smeSync Supabase client queue | sme_profiles, sme_categories, sme_transactions |
| debtStore | Local per-user state and Supabase table access | debts |
| recurringExpensesStore | Per-user cache and queued/direct Supabase sync paths | recurring_expenses |
| moneyProjectsStore | Per-user cache; shared offline outbox (`money_project`) | money_projects; reads budget_transactions |
| vaultStore | Per-user cache; budget mutation queue integration | vault_deposits; savings_goals where used |
| cashFlowStore | Per-user local cache and profile/remote operations | profile cash-flow fields and related budget data; inspect exact profile columns before schema work |
| lessonsStore | Supabase lessons query with bundled fallback | lessons |
| progressStore | Supabase user-scoped reads/upserts | user_lesson_progress |
| notificationsStore | Supabase user-scoped reads/upserts with campaign and own-recipient RLS | announcement_campaigns, announcement_campaign_recipients, user_announcement_reads |
| profileVitalsStore / personalizationStore | Local cache plus profile/onboarding persistence | profiles, user_onboarding_state, user_activity_log |
| AI stores | Local chat shell/analysis state and Supabase transport/history | ai_chat_history, ai_chat_usage_daily, ai_user_context, ai_analysis_cache |
| smsTrackingStore | User-keyed AsyncStorage status/preferences | No transaction truth; SMS import writes through sms_import_logs and budget_transactions |

**Verified:** Budget uses the per-user shared outbox under its `budget` domain, with an idempotent migration from the legacy budget queue. The outbox also holds literacy mutations. SME retains its separate queue and sync adapter pending D5.3 migration. Budget APIs still cover selected recurring, debt, cash-flow, and vault writes; the stores expose different workflows and hydration behavior.

## Public web modules

| Area | Main paths | Owns |
| --- | --- | --- |
| Route tree | cediwise-web-official/src/routes/ | Home, about, contact, pricing, salary calculators/share routes, budgeting/debt/insights/SME/literacy explainers, tutorials, changelog, feedback, legal |
| Layout and UI | src/components/layout/; src/components/landing/; src/components/ui/ | Site navigation, page structure, landing content, shared interaction primitives |
| Salary logic | src/lib/ghanaTax.ts; src/lib/salaryCalculatorUsage.ts | Static 2026 fallback and calculator usage limits |
| Server functions | src/serverFns/beta.functions.ts; changelog.functions.ts; feedback.functions.ts; newsletter.functions.ts | Google Directory beta join, release reads, feedback submission/list helper, newsletter subscription |
| Nitro endpoints | server/api/v1/sms-import.post.ts; server/api/newsletter/unsubscribe.get.ts; server/api/download-latest-apk.get.ts; server/routes/sitemap.xml.get.ts | Authenticated MoMo import, signed newsletter unsubscribe, latest APK redirect/download and sitemap |
| Server adapters | server/lib/sms-import/; server/lib/newsletter.ts; server/lib/supabase/admin.ts | SMS authentication/parsing/insert, newsletter persistence and email, server-side Supabase clients |
| Agent negotiation | cediwise-web-official/src/start.ts; src/lib/agent/; public/llms.txt; public/llms-full.txt; public/robots.txt | Request middleware for `Accept: text/markdown` (homepage Markdown, Markdown 404/406, `Vary: Accept`), agent-facing llms files and crawler rules |

Public routes observed:
- /, /about, /contact, /pricing
- /salary-calculator and /salary-calculator/$amount
- /try-salary-calculator and /try-salary-calculator/$amount
- /budgeting-tool, /debt-dashboard, /spending-insights, /sme-ledger, /financial-literacy
- /tutorials, /changelog, /feedback, /privacy, /terms

## Admin dashboard modules

| Area | Main paths | Owns |
| --- | --- | --- |
| Login and access shell | cediwise-dashboard/app/(auth)/; app/(dashboard)/layout.tsx; lib/auth.ts; lib/supabase/server.ts | Session lookup and layout-level admin membership check |
| Overview and analytics | app/(dashboard)/page.tsx; app/(dashboard)/analytics/; lib/actions/dashboard.ts; lib/actions/subscriptions.ts | Education, user, and subscription metrics |
| Users | app/(dashboard)/users/; lib/actions/users.ts | Auth user directory, profiles, devices, version status, profile editing |
| Learning administration | app/(dashboard)/learning-data/; lib/actions/lessons.ts; literacy-content.ts; progress.ts; lesson-feedback.ts; tbill-rates.ts | Lesson CRUD, quiz/glossary publishing and audit history, learner progress, feedback resolution, T-Bill rates |
| Tax administration | app/(dashboard)/tax-config/; lib/actions/tax-config.ts; lib/actions/tax-source-actions.ts; supabase/functions/tax-source-preview/ | Tax configuration listing and publication with source/version/effective-date validation; fixed-source GRA/SSNIT preview runs in an Edge Function |
| Mobile operations | app/(dashboard)/app-updates/; app/(dashboard)/feature-flags/; lib/actions/app-versions.ts; lib/actions/mobile-feature-flags.ts | Admin-only per-platform update floor and audited feature rollout controls |
| Feedback/support | app/(dashboard)/feedback/; app/(dashboard)/notifications/; lib/actions/feedback.ts | App feedback and learning-feedback triage |
| Messaging | app/(dashboard)/announcements/; app/(dashboard)/emails/; app/(dashboard)/sms/; lib/actions/announcements.ts; lib/announcements/; emails.ts; sms.ts | Push campaign audience search, preview, snapshot, confirmation, per-device reporting and recovery; a restricted idempotency ledger prevents replay after campaign deletion; email/SMS campaign creation, delivery records and status |
| Admin client | lib/supabase/admin.ts | Service-role Supabase client. This bypasses RLS and must stay server-only and action-authorized |

**Verified security gap:** Several module-level “use server” action files create the admin client from exported functions without checking the current request’s admin membership inside each function. Push announcement actions now have per-action admin checks; email/SMS recipient-builder and other action modules remain to be reviewed. The layout guard does not authorize an independently invoked action. See Technical Debt.

## Supabase data ownership

The ordered migration snapshot defines the following tables. This is a navigation map, not a full column or policy audit.

| Domain | Tables and owning code |
| --- | --- |
| Identity and operations | admin_users, profiles, user_onboarding_state, user_activity_log, trigger_dismissals; auth and profile modules |
| Personal budget | income_sources, budget_cycles, budget_categories, budget_transactions, budget_templates, budget_adjustments_log, spending_patterns, utility_logs; budget modules |
| Debt, recurring and savings | debts, recurring_expenses, savings_goals, vault_deposits; debt/recurring/vault modules |
| SME ledger | sme_profiles, sme_categories, sme_transactions; SME store/sync |
| Learning | lessons, literacy_quizzes, literacy_glossary, literacy_content_history, user_lesson_progress, lesson_feedback, learning_streaks, literacy_events, live_tbill_rates; literacy modules and dashboard |
| AI and reminders | ai_chat_history, ai_chat_usage_daily, ai_chat_quota_reservations, ai_analysis_cache, ai_user_context, ai_cost_log, economic_context, scheduled_reminders; Edge Functions and mobile AI/reminder code |
| Billing | subscriptions, momo_charge_attempts, subscription_activity_log, subscription_reminders, paystack_applied_charges; server-owned billing Edge Functions, mobile paywall, dashboard |
| Operations config | mobile_feature_flags, mobile_feature_flag_history, app_versions, app_version_policy_history; rollout/update readers and dashboard publishers |
| Email/SMS campaigns | email_campaigns, email_recipients, sms_campaigns, sms_recipients; dashboard campaign actions and Edge senders |
| Public support and import | feedback, newsletter_subscribers, sms_import_logs, sms_webhook_credentials; website/server API and dashboard |

**Verified:** Migrations enable RLS on the baseline user-data tables and define self-ownership policies for common user records. **Needs Validation:** Review the ordered policy changes and compare them with the active Supabase project before relying on current remote authorization.

## Backend function groups

**AI:** ai-chat, ai-analyze-budget, ai-analyze-cycle, ai-budget-nudge, ai-rebalance-plan, ai-suggest-profile. `ai-chat` reserves daily quota through service-role-only atomic database functions. Shared code is in supabase/functions/_shared/ai/.

**Billing:** billing-plan-catalog, billing-bootstrap-subscription, billing-schedule-downgrade, billing-schedule-cadence, billing-upgrade-quote, billing-release-checkout, billing-apply-credit-upgrade, billing-paystack-manage-link, paystack-initiate, paystack-momo-charge, paystack-momo-status, paystack-webhook, subscription-janitor. Shared plans, proration, contracted-price and verified MoMo amount evidence live under supabase/functions/_shared/. The yearly billing migration adds `subscription_contract_prices`, `subscription_credit_upgrade_intents`, and a nullable historical `momo_charge_attempts.amount_pesewas`; these describe local source only until the migration/functions are deployed and verified together.

**Other:** daily-cash-flow-check, delete-account, generate-reminders, send-announcement.

**Tax source preview:** tax-source-preview. Server-side fixed-host GRA/SSNIT fetch, HTML parsing, bounded PDF text extraction, source validation and provenance generation. The dashboard invokes it only from an admin-guarded Server Action using server-held service credentials; it does not write tax configurations.

Each Edge Function owns its own request checks, data selection, failure handling and provider contract. Do not assume a single auth or retry interface across them.

**Needs Validation:** Mobile phone auth invokes auth-phone-firebase, but that function is absent from the local function source tree. The local Edge Function inventory therefore does not include the phone-token exchange implementation.

## Architectural seams and concentration

- **Verified:** useBudget.ts is 2,226 lines, budgetSync.ts is 850 lines, budgetHydrate.ts is 306 lines, and the main budget route is 1,043 lines in the inspected tree.
- **Inferred:** Budget operations, remote mutation mapping, local queue policy and UI orchestration are difficult to reason about locally because a change can cross these broad modules. The existing public hook is a useful seam; module depth and testability should improve behind it rather than expanding its caller contract.
- **Verified:** SME has a separate storage/queue/sync implementation with overlapping retry and mutation concepts. **Inferred:** These two adapters can diverge in error, ordering and retry semantics.
- **Verified:** Tax calculations are represented in mobile primary code, a separate mobile educational calculator, a separate website fallback, and a hard-coded SME VAT engine. See DATA_FLOW.md and TECHNICAL_DEBT.md.
- **Needs Validation:** Whether these shapes create measured latency, frame drops, or poor task completion needs runtime profiling and usability checks. Static file size is a maintainability signal, not a performance measurement.

