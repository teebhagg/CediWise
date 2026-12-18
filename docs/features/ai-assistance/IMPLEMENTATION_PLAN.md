# AI intelligence: implementation plan

**Feature ID:** CW-MOB-12  
**Last reviewed:** 2026-12-12
**Status:** Partial. The owner approved AI assistance direction, local caller-auth guards, implementation, and the working privacy, retention, cost and notification defaults recorded below. Source now includes opt-in consent, withdrawal deletion, provider-cost reservations, and consented reminder/nudge processing. The new database migration has not been applied. Current edited source has not passed a local Edge Runtime or authenticated API test: Deno is unavailable, Supabase CLI status cannot access the Docker socket, and local API ports are closed. No hosted or production checks were run.
**Scope:** `IMPROVEMENTS.md` in this folder. Paid-only expense export is tracked in `../expense-management/CODEX_HANDOFF.md`, item 18.

## Rules for every task

- Failing test first, smallest change, then device check. Source, tests, device, deployment and production are separate evidence.
- DDL goes in timestamped `supabase/migrations/` with owner-only RLS and cross-user negative tests.
- No remote push, deploy or cron change without the owner's explicit request.
- Event and insight writes are idempotent, user-scoped and safe offline. No financial values in PostHog or logs.
- New behaviour sits behind server flags, off by default, with a kill switch for push and for AI wording.
- Extend `notifications-reminders` and the server-managed configuration; do not build parallel paths. Resolve CW-MOB-14's preference fallback before D5.

## Phases (in order)

### Phase 0 — Make current behaviour safe (A0, A1)

- [ ] Verify the deployed `announcement_deliveries` schema and schedules (read-only, with owner approval).
- [ ] A0: delivery log that matches the schema; cooldown that fails closed; caller secret on both jobs; ordered paging.
- [ ] A1: per-function inventory and tests for anonymous, wrong user, quota, malformed output, timeout.
- **Local update (2026-12-11):** `ai-budget-nudge` and `daily-cash-flow-check` now require `x-internal-service-token`, checked against `CRON_SECRET` or the service-role fallback. The schedule callers, gateway settings and secret values remain unverified; the A0 gate is still open.
- **API-first verification (2026-12-11):** Supabase local Edge Functions served successfully. Missing/invalid user credentials and wrong internal tokens returned 401 on all seven AI routes; OPTIONS preflight returned 200. The local database confirms `announcement_deliveries` has no `user_id`, `announcement_id` or `delivered_at` columns, so delivery cooldown/logging still needs an approved retention/data design. User 501 paging and authorized provider-backed behavior were not exercised.
- **Owner-approved working defaults (2026-12-11):** explicit opt-in before financial context reaches Groq; CediWise AI context/history retention up to 90 days and Groq reliability/abuse access or retention disclosed as up to 30 days; withdrawal deletes stored AI content and removes user links from cost records; monthly provider-cost ceiling USD 0.10 per user; two pushes per user's local calendar day, quiet hours 21:00–08:00, existing N-02 48-hour and AI-nudge 72-hour cooldowns; keep current 5/20/50 daily chat quotas; only manually verified and cited official Ghana primary sources may be used for real-world context; guidance remains educational with no buy/sell instructions or model-generated tax determinations. No new entitlement, pricing or provider feed is added.
- **Current implementation slice (2026-12-11):** consent checks now guard all Groq-backed routes, including `generate-reminders`; scheduled AI and cash-flow pushes page safely, respect consent/preferences, quiet hours and atomic caps/cooldowns, and record Expo ticket outcomes in a service-only ledger. AI inference routes reserve model-priced monthly cost before provider calls and settle reported token usage. Mobile profile includes consent controls and revocation clears server and local AI caches. These are source changes only until the migration and Edge API checks run.
- **Current local test blocker (2026-12-11):** The latest source passes are pending. Earlier API smoke results apply to the prior source snapshot only. Current `supabase functions serve` cannot inspect Docker because access to `/Users/mac/.docker/run/docker.sock` is denied; no local API is listening on port 54321. Deno, authenticated inference, Expo delivery, and pgTAP remain unverified. Applying the draft migration to the local stack needs explicit approval. Do not infer schema or hosted state from these files.
- **Safeguard gap closure (2026-12-11):** Source now accounts conservatively for ambiguous fallback billing and missing token usage, keeps provider timeouts active through response parsing, preserves original memory ages and filters old chat history, reads each profile's timezone, rechecks preferences/quiet hours close to dispatch, and binds persisted content and AI push claims to the consent event that started the work. Focused helper tests pass in a Node harness; local API and pgTAP remain blocked as recorded in `CURRENT_STATE.md`. This does not complete roadmap D1–D10.
- **Exit:** two consecutive runs send one push; unauthorized calls are refused; user 501 is processed.

- **Schedule caveat:** The configured N-02 quiet window is 21:00–08:00 Africa/Accra. The historical 06:00 GMT trigger falls inside that window and would suppress delivery; move the external schedule after 08:00 before enabling it. No schedule was changed here.

### Phase 1 — Insights without AI (D1, D2, D3, D4, D9, B2)

- [x] Owner decisions: privacy consent, retention, provider-cost ceiling, notification limits, allowed external sources and advice boundary (working defaults recorded above; not a legal-compliance determination).
- [ ] D1: event schema and offline queue. Start with expense, budget and debt actions, then the other areas.
- [ ] D2: baselines from past cycles, with an explicit "not enough history" state.
- [ ] D3: detectors as pure functions with golden fixtures; one health-score definition.
- [ ] D4: insight card after the action; never blocks or slows saving.
- [ ] D9 and B2: view/delete/pause controls; confirm-before-write.
- **Exit:** adding an expense online or offline shows a correct card or nothing; account switch leaks nothing; deletion removes events and model.

### Phase 2 — Smart notifications (D5, D8)

- [ ] D5: single orchestrator; nudge and cash-flow claim/record paths are implemented locally; scheduled reminder delivery remains app-managed and full orchestration is incomplete.
- [ ] D8: record outcomes; ranking uses them.
- **Exit:** cap, quiet hours, cooldown, opt-out and failed-preference cases pass; duplicates are impossible on retry.

### Phase 3 — Real-world context and AI (D6, D7, C1, B1)

- [ ] D6: table, dashboard editor with admin authorization, source and expiry (after the dashboard authorization work, CW-ADM).
- [ ] D7: structured AI input, number validation, template fallback, prompt-injection tests on user notes, per-user cost cap.
- [ ] C1 and B1: calculator-backed what-ifs; "using this data" disclosure.
- **Exit:** unsupported figures are rejected; stale indicators are not shown; provider outage still yields code-written insights.

### Phase 4 — Premium and growth (D10)

- [ ] Server-enforced paid entitlement for AI features, including trial, grace and expiry.
- [ ] Holdout group and non-sensitive metrics: insight viewed, acted, dismissed, push opt-out, upgrade from insight, cost per user.
- [ ] Staged rollout: internal, small share, then all. Set success and stop thresholds before starting.
- **Exit:** the owner can compare insight users with the holdout and switch features off.

## Quality bar for "intelligent"

Review a sample from real-shaped test accounts before each rollout stage:

- Every figure matches the database.
- The insight is specific to this user and says what to do next.
- It does not repeat a dismissed point or contradict the app's own totals.
- Sparse data produces an honest "not enough yet".

## Verification commands (not run)

- `cd cediwise-mobile-app && npm test -- --runInBand && npm run lint`
- `cd cediwise-dashboard && npm test && npm run lint && npm run build`
- `npx supabase test db` on the local stack after migrations

## Independent review follow-up (2026-12-12)

The reviewed source now reserves worst-case cost for both primary and fallback model attempts and settles ambiguous provider failures conservatively; memory facts/preferences retain item timestamps and cleanup prunes expired entries; summaries use their own update timestamp; shared Groq calls have a 30-second default timeout (the streaming chat path uses 45 seconds). Scheduled jobs read the most recent AI-session timezone and use the documented Africa/Accra fallback when no valid session timezone exists. These are source observations; Deno is not installed in this environment, so the Edge Function unit suite was not run in this pass. The nudge performs consent-event checks before claiming and immediately before dispatch, but a withdrawal can still race the final check and third-party Expo request. The push contains only a generic check-in, without financial details. Eliminating that in-flight race would require an explicit notification/consent contract beyond the current database-to-provider boundary; keep it open rather than claim atomic revocation.
