# CW-MOB-12 — AI assistance

**Last reviewed:** 2026-12-30 (actions, memory and default-on AI; other sections 2026-12-12)
**Evidence status:** Mobile, Edge Function and migration source reviewed. An earlier local Edge API auth smoke test passed on the then-current source snapshot; current edited source has not been served or API-tested. Deno is unavailable, Supabase CLI status cannot access the Docker socket, and local Supabase API ports are closed. Local source now cancels queued AI-generated OS reminders on consent withdrawal. Independent review found a remaining race between the last consent check and Expo dispatch, partial timezone coverage, and detached chat persistence. No live inference, quota, provider configuration, or production secret was checked.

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
- Nudges are decided by code rules (`shouldNudge` in `aiContextFacts.ts`) and make no AI request (local, 2026-12-30; the deployed version still uses the model).
- `ai-budget-nudge` reads at most 500 profiles without ordering or paging.
- No nudge open, action or dismissal record was found.
- The server computes its own approximate health score; parity with the app's score was not checked.
- No cron schedule for `ai-budget-nudge` or `daily-cash-flow-check` was found in migrations; the `generate-reminders` schedule is commented out. Schedules may exist outside the repository.

**Defects found in source (not reproduced at runtime)**
- `ai-budget-nudge` and `daily-cash-flow-check` filter and insert `announcement_deliveries.user_id`, `announcement_id` and `delivered_at`. No local migration defines these columns. If the deployed schema matches, the cooldown read errors (ignored, so treated as "not sent") and the log insert fails: users could be pushed on every run.
- Both functions now check an internal service token in local source. The local config has no explicit `verify_jwt` entries for them; deployed gateway settings, secret values, and scheduled caller headers remain unverified.

**Needs external verification:** deployed schema, schedules, function settings, push delivery and model output quality.

**Local follow-up (2026-12-11):** `ai-budget-nudge` now validates the parsed nudge contract and suppresses pushes for malformed or incomplete positive responses. Diagnostic logs and error responses in `ai-chat`, `ai-analyze-budget`, `ai-analyze-cycle`, `ai-budget-nudge`, `ai-rebalance-plan`, `ai-suggest-profile` and `daily-cash-flow-check` omit arbitrary error/provider payloads. Both scheduled notification functions now require an internal service token in local source. A local Edge API smoke test confirmed missing/invalid user credentials and wrong internal tokens return 401 across all seven AI routes; `ai-chat` and `ai-analyze-cycle` now authenticate before validating request fields. OPTIONS preflight returned 200. The local database schema confirms `announcement_deliveries` lacks the user/type/delivery-time columns the two scheduled functions query and insert. Focused mobile tests and shared-helper type checks passed; Deno tests, successful authenticated inference, delivery schema/cooldown repair, schedule caller configuration and deployed Edge Function behavior remain unverified.

## Source map

See paths in section 4, docs/architecture/DATA_FLOW.md and docs/audits/SECURITY_AUDIT.md.

## 2026-12-11 implementation update

The owner-approved defaults are in `IMPROVEMENTS.md`. Current source adds opt-in Groq consent, withdrawal deletion, monthly model-cost reservations, consent gating for all Groq-backed functions, and scheduled push paging/quiet-hour/cap/cooldown handling through a service-only delivery ledger. This supersedes the earlier local follow-up above where delivery-schema repair, paging, cost controls, and consent were still described as unimplemented.

**Verification boundary:** The current source passes `git diff --check`, TypeScript syntax transpilation across 40 Edge/shared files, 23 focused shared-helper tests under a Node TypeScript harness, and the focused mobile Jest suite (4/4). The 38-assertion pgTAP plan matches its assertion count. The current local Edge API is unavailable because Docker socket access is denied; Supabase CLI status also hit a sandbox denial writing its telemetry file. The migration is unapplied and pgTAP/API tests have not run. Authenticated provider calls, pushes, device behavior, hosted configuration, deployment and production behavior are unverified. An Expo push already in flight may complete if consent is withdrawn concurrently.

**Safeguard source update (2026-12-11):** Fallback billing allowances at current Groq rates, conservative reservations for ambiguous/missing usage, full-body Groq timeouts, item-aged 90-day memory, latest AI-session timezone lookup with an Accra fallback when absent or invalid, explicit reminder opt-in checks and same-consent-event persistence/claim guards now cover the reviewed edge cases. These are local source changes only; no migration or hosted service was changed.


## Kwadwo as CediWise AI (2026-12-25)

Observed in source, not released.

- The mascot (`cediwise-mobile-app/components/mascot/Kwadwo.tsx`) replaces the old face avatar on the Budget chat button, the chat welcome, the waiting-for-reply row, AI Insights and the Budget overview. The Business screen's chat link now shows him too.
- The welcome reads "Hi, I'm Kwadwo" and says he is CediWise AI. Screen titles are unchanged (CediWise AI, Debt Assistant, SME Assistant).
- On the chat button he moves for two loops (about 10 seconds), then rests, to avoid constant redrawing.
- The chat, nudge and reminder prompts now name the assistant Kwadwo, and the chat prompt tells him never to pose as a human (`supabase/functions/_shared/ai/aiPromptTemplates.ts`, `generate-reminders/index.ts`). Not deployed: `ai-chat`, `ai-budget-nudge` and `generate-reminders` need deploying before replies change. The budget analysis prompt keeps "CediWise AI" because its output never names the assistant.
- Checked on an iPhone 17 Pro simulator through a temporary preview screen with sample messages: welcome, waiting row, loading insights and chat button. Unverified: a signed-in live chat, the Business and Budget overview screens themselves, Android, small phones and large text.

## AI, automation and memory audit (2026-12-30)

Findings and next steps: [AI, automation and memory audit](../../audits/AI_AUTOMATION_AUDIT_2026-12-30.md).

- Observed in production metadata: the AI functions are deployed, but no schedule runs reminders, nudges or cycle analysis.
- Observed in source: AI permission is on by default since migration `20261220090000`. This supersedes the opt-in wording above.
- Local source change, not deployed: memory survives business chats, drops replaced facts, dates each fact and includes recent chat summaries. Long chats now send the newest 24 messages. Shared AI tests pass (60); the chat function was not run.

## Actions, memory and default-on AI (2026-12-30)

Local source, not deployed.

- **Actions:** the server checks each proposal against the user's categories and debts. The app claims it (`applying`), saves it, then marks it `applied`, and offers Undo while the chat stays open. The claim is kept on the phone, so a lost reply or a closed app can be picked up again without saving twice; another phone cannot take it over. Business chat cannot change records.
- **Memory:** facts and preferences stay until the user removes them (newest 50 of each). Chat summaries and cycle insights expire after 90 days. Profile → AI and memory explains this and offers Remove and Clear all. Forgetting also cancels memory saves still running in the background (`ai_memory_generations`).
- **Default on:** AI is on unless the user turns it off. A one-time guide, the chat welcome, the Budget insights card and the settings screen explain it.
- **Release order:** migrations `20261230090000`, `20270102100000` and `20270103090000`, then `ai-chat` and the other functions that import `_shared/ai`, then the app. The new app cannot confirm actions without the migration.
- **Checked:** shared AI tests, database tests and mobile tests. On an iPhone 18 Pro simulator with local Supabase and hand-written AI replies: add expenses with a double tap, undo, change a limit, add a debt, an action already applied elsewhere, remove one memory item, clear all.
- **Checked with real AI replies** (Groq test key, local Supabase, same simulator): expenses, limit, split, new category, new debt and debt payment proposals; unknown category, 120% split and business chat all answered without an action. Debt payment, split and category were confirmed and undone in the app. This found and fixed:
  - Proposals said the change was already made. The server now uses its own wording, and draft wording is not streamed.
  - One-off spending and budget changes were stored as lasting facts. Extraction now reads only the newest message and skips them.
  - Groq can end a reply with `tool_use_failed` or `json_validate_failed`, mostly on the backup model. The error was ignored; the reply is now recovered and checked as usual.
  - Undo used an out-of-date budget and could be refused. Saves now use the current budget and retry.
- **Limits seen:** the test key allows 8,000 tokens a minute, about four chats. Above that the app uses the backup model, then shows an error. The production key's limit was not checked. A debt payment can be undone only once it has synced, usually a few seconds.
- **Token use (2026-12-30, local):** a chat sends about 1,800 input tokens, down from about 2,770. The shared prompt comes first so the provider can reuse it: never put dates or user data in `chatStaticPrompt`. Shares, pace and limits come from `aiContextFacts.ts`; plain questions and commands skip the memory step (`aiMemoryGate.ts`). Open findings for the other AI screens are in the audit's token section.
- **Figures come from code (2026-12-30, local):** the Budget sentence, the Insights forecast and savings amounts, and the whole Balance for me plan. Insights facts are written by `budgetFindings`; the model only suggests actions, which `usableAdvice` checks. Keep the `ai-analyze-budget` response shape, and keep `ai-rebalance-plan` deployed: installed apps still call both.
- **When Insights uses AI:** only after the user opens AI Insights.
- **Checked (2026-12-30, iPhone simulator):** a budget check-in arrives, opens Budget and shows the reason; Insights and Suggest budget explain a used-up allowance, AI being off, and an outage.
- **Unverified:** Android, production, and delivery through Expo to a real phone.
