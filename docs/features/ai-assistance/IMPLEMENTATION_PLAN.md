# AI intelligence: implementation plan

**Feature ID:** CW-MOB-12  
**Last reviewed:** 2026-12-05  
**Status:** Proposed. Documentation only; no application code, schema or configuration changed.  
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
- **Exit:** two consecutive runs send one push; unauthorized calls are refused; user 501 is processed.

### Phase 1 — Insights without AI (D1, D2, D3, D4, D9, B2)

- [ ] Owner decisions: consent, retention, free/paid split.
- [ ] D1: event schema and offline queue. Start with expense, budget and debt actions, then the other areas.
- [ ] D2: baselines from past cycles, with an explicit "not enough history" state.
- [ ] D3: detectors as pure functions with golden fixtures; one health-score definition.
- [ ] D4: insight card after the action; never blocks or slows saving.
- [ ] D9 and B2: view/delete/pause controls; confirm-before-write.
- **Exit:** adding an expense online or offline shows a correct card or nothing; account switch leaks nothing; deletion removes events and model.

### Phase 2 — Smart notifications (D5, D8)

- [ ] D5: single orchestrator; move nudge, cash-flow and reminder pushes under it.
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
