# CW-MOB-12 — AI assistance

**Last reviewed:** 2026-12-05 (section 13 added; sections 1-12 date from 2026-10-28 and were not rechecked)  
**Evidence status:** Mobile, Edge Function and migration source reviewed. No live inference, quota, provider configuration, or production secret was checked.

## 1. Purpose and problem solved

Provides conversational explanations and personalized budgeting guidance using user-provided financial context, reducing the effort needed to interpret budgets and plan next actions.

## 2. Target user and expected outcome

Users seeking help understanding a budget, cycle, debt or financial profile. Expected outcome: receive a contextual answer or suggested action, then decide whether to apply any proposed change. AI output should not be treated as authoritative tax, investment or lending advice.

## 3. Current capabilities and journey

Entry points include general, budget and debt chats; budget analysis, cycle analysis, profile suggestions, nudges and rebalancing. The client builds context and sends requests to separate Supabase Edge Functions; the UI renders responses, errors and chat history. Some suggestions can lead to budget/profile mutations, but each function has its own request and auth contract.

## 4. Screens, components, state, services, persistence

- Screens: cediwise-mobile-app/app/ai-chat.tsx; app/budget/ai-chat.tsx; app/debt/ai-chat.tsx; Vitals suggestions and budget surfaces.
- UI/hooks: components/features/ai/AIUnifiedChatPanel.tsx; hooks/aiChatTransport.ts, aiChatStream.ts, useAIBudgetAnalysis.ts; AI-related stores.
- Backend: supabase/functions/ai-chat, ai-analyze-budget, ai-analyze-cycle, ai-budget-nudge, ai-rebalance-plan, ai-suggest-profile, generate-reminders; shared code under supabase/functions/_shared/ai/.
- Persistence: ai_chat_history, ai_chat_usage_daily, ai_user_context, ai_analysis_cache, ai_cost_log, as defined by local migrations; Groq is the source-level provider integration.

## 5. Business rules, validation, calculations, edge cases

Function-specific schemas, authentication, usage limits and response parsing differ. The mobile chat transport sends context/history and processes streamed or structured responses; analysis functions return typed suggestions consumed by app code. Chat session fetching is bounded to the last 300 history rows, so older sessions may not appear. Local migration names and default model strings do not prove live limits, provider, or deployed schema.

## 6. Loading, empty, success, error, offline

UI contains chat loading/stream behavior and transport error handling. Requests require network access; no offline inference path was found. Stored history is a separate read path and may be unavailable when Supabase is unreachable. Exact timeout, partial stream, retry, quota-exhausted and malformed-response behavior was not exercised this turn.

## 7. Dependencies

Depends on authentication, budget/profile/debt data, Edge Function deployment, Supabase tables and secrets, Groq availability, network connectivity and client response-schema compatibility. Suggested mutations depend on the relevant feature’s validation and persistence path.

## 8. Functional limitations and confusing flows

Different AI tools are separate functions and may have different eligibility, quotas and data context. Product-level consistency and user visibility into what data is sent were not established. Context window/history cap may omit earlier conversation context. Users may not distinguish educational guidance from tax/financial advice.

## 9. Defects and failure modes

- **Confirmed source limitation:** history fetch is capped to the newest 300 rows; earlier sessions can be omitted from the client view.
- **Inferred risks:** provider/network failure, quota exhaustion or response-schema drift can leave an incomplete or unusable answer; exact recovery is unverified.
- No single cross-function authorization defect is asserted: inspect each function independently before making that claim.

## 10. Performance, accessibility, security, testability

Latency, token usage and cost have not been measured. User financial context is sensitive; verify minimization, retention, deletion cascade, logging redaction and authorization for every function. Streaming status and error announcements need screen-reader validation. Schema fixtures and contract tests are important because each function has a distinct contract. Avoid optimizing based on unmeasured latency.

## 11. Missing capabilities and requirements to confirm

Confirm which data is sent per tool, retention/deletion expectations, advice boundaries, human escalation, response provenance, quota behavior, retry semantics, supported chat-history depth and whether generated suggestions can be applied without confirmation. Confirm user-visible disclosure and policy language.

## 12. Proposed improvements

- **Quick wins:** disclose context included in each request and show clear “estimate/guidance” labeling; standardize recoverable error messages.
- **Medium effort:** add per-function contract, auth/quota and malformed-response tests; make history pagination explicit; add redacted observability for latency/errors.
- **Substantial:** introduce a shared, versioned AI request/response boundary and a user-controlled data/retention model across all assistance tools.

## 13. Intelligence assessment (2026-12-05, source and migrations only)

**Conclusion:** the AI is a reactive assistant over a snapshot of budget and debt data. It does not react to user actions, use external context or learn from outcomes.

**Observed**
- Context (`_shared/ai/aiContextAssembly.ts`): total income and recurring amounts, latest cycle categories and spend, last 15 transactions, active debts with snowball/avalanche projections, four profile fields, chat-derived memory and up to 3 cycle insights.
- Not in that context: SME ledger, savings vault, T-bill rates, salary/PAYE detail, MoMo import state, lesson progress, subscriptions, cash flow, multi-cycle baselines, any economic or calendar data. Other functions' own prompts were not reviewed for these.
- No server pipeline runs AI in response to an expense, payment, deposit or lesson. Client-side triggers in each screen were not exhaustively traced.
- Nudges are decided per user by the model (`should_nudge`), not by code rules.
- `ai-budget-nudge` reads at most 500 profiles without ordering or paging.
- No nudge open, action or dismissal record was found.
- The server computes its own approximate health score; parity with the app's score was not checked.
- No cron schedule for `ai-budget-nudge` or `daily-cash-flow-check` was found in migrations; the `generate-reminders` schedule is commented out. Schedules may exist outside the repository.

**Defects found in source (not reproduced at runtime)**
- `ai-budget-nudge` and `daily-cash-flow-check` filter and insert `announcement_deliveries.user_id`, `announcement_id` and `delivered_at`. No local migration defines these columns. If the deployed schema matches, the cooldown read errors (ignored, so treated as "not sent") and the log insert fails: users could be pushed on every run.
- Neither function checks the caller in its own code. `config.toml` sets `verify_jwt = false` only for `generate-reminders`, so platform JWT verification would apply by default; a public anon key normally passes it. Deployed settings are unverified.

**Needs external verification:** deployed schema, schedules, function settings, push delivery and model output quality.

## Source map

See paths in section 4, docs/architecture/DATA_FLOW.md and docs/audits/SECURITY_AUDIT.md.

