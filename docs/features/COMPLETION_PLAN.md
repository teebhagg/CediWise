# Feature completion plan (executor: Haiku)

**Status:** Draft, 2026-12-08. Decisions marked **[D#]** are pending owner answers; do not start a phase whose decisions are open.
**Inputs:** each `docs/features/*/IMPLEMENTATION_PLAN.md`, `CURRENT_STATE.md`, the Codex logs, and `expense-management/CODEX_HANDOFF.md` (R1–R17, U1–U4).
**Working list of open items:** 341 unchecked lines across 23 plans (snapshot in the session scratchpad).

## Key finding before any work

Many unchecked boxes are stale. Several plans' status lines say A1/B1/C1 are implemented while their `X.1`/`X.3` template steps stay unticked (for example debt-management, home-overview, expense-management). Counting boxes overstates the work. Phase 0 fixes the ledger first so later phases chase real gaps only.

## Ground rules for the executor

1. **Local only.** Supabase at `127.0.0.1:54321` (Docker). Never run `db push`, function deploys, store submissions or writes to the hosted project `ihvnyefiazsksxsrauiv`.
2. **No release builds.** Use Metro (`npx expo start --port 8081`) and the debug dev clients (`npx expo run:ios --no-bundler --device 9532A70C-5687-4631-8F18-98EEA26171E8`, `npx expo run:android --no-bundler --device Pixel_9`) only when native code changed.
3. **Test first.** Each change: failing test → smallest fix → focused tests → `npx tsc --noEmit` → full `npx jest` at phase end → pgTAP for SQL changes.
4. **Partial means investigate.** For any item marked Partial, find the root cause (reproduce, read source, check the evidence that failed) before writing a fix. Record the cause in the Codex log.
5. **UI check per item.** Each user-visible item gets a simulator/emulator walkthrough with a screenshot saved under `docs/audits/evidence/<date>-<feature>/`.
6. **Escalate, do not decide.** Stop the item and add it to "Needs owner" when it needs a product, legal, tax, payment-key or hosted decision.
7. **No commits.** At each phase gate, write a commit proposal (Intent / Content / `type(scope): message`) and wait for the owner.
8. **Status labels:** Done (local evidence complete), Local-done / hosted-pending, Partial (cause recorded), Blocked (named dependency), Needs owner.

## Phases

### Phase 0 — Reconcile the plans (no code)
For every feature: compare each unchecked box with the status line, source and tests. Tick boxes with evidence; relabel the rest using the status labels. Output: a refreshed table at the end of this file with real gaps per feature.
**Gate:** owner reviews the refreshed table. **[D3]**

### Phase 1 — Verification-only mobile items
Items where code exists and only integration/E2E/device evidence is missing. Candidates: savings-vault (A1.4, B1.4), home-overview (A1.4, B1.4, C1.4), financial-literacy (A2.4, B1.4, C1.4, C2.5), onboarding-personalization (A1.4, A2.3, A2.4, B1.4, C1.4), debt-management (A1.4, A2.4, B1.4), notifications-reminders (A1.4, B1.4, C1.4), investment-tbill (A1.4, B1.4), expense-management (A1.4, B1.4, C1.4).
Per item: write or extend the integration test, run it, walk the UI, save evidence, tick the box.
**Gate:** full Jest + tsc pass; evidence saved; commit proposal.

### Phase 2 — Partial fixes
Every Partial row in the Codex logs and plans (for example R4 rollover on device, home-overview Android large-text layout, SME A2 account-switch QA, the P1/P2 review findings in `expense-management/CODEX_LOG.md`). Per item: reproduce → root cause → failing test → fix → re-verify on device.
**Gate:** as Phase 1.

### Phase 3 — Remaining mobile build work
Real unbuilt slices: budget-tracking (A1–A3 …), debt-management C1 and D1, sme-ledger C2.4/C2.5/D3.1, subscriptions-billing WP items, investment-tbill C1/D1/D2, expense-management D1/D2, notifications D1. Each slice: TDD, migration only through `supabase/migrations/` with pgTAP, UI walkthrough.
**Gate:** as Phase 1, plus pgTAP suites pass. **[D2] [D6]**

### Phase 4 — Dashboard and web services
admin-operations D1/D2, admin-communications A1–D1, admin-learning-tax A1–B1, web-services A1–C1, authentication A1–B1. Tests via each app's own `package.json` scripts; browser walkthrough of local dashboard.
**Gate:** dashboard/web test, lint and build pass. **[D1]**

### Phase 5 — Proposal-only features
account-settings-support, ai-assistance, salary-and-tax, spending-insights-cash-flow, web-marketing. Approval of each proposal comes first. **[D4]**

### Parked (owner decisions already open)
R5 SMS policy, R7 VAT specialist, R10/R12 semantics, R11 Paystack test keys, R17 backup gap, hosted verification items. **[D5]**

## Decisions
Recorded here as the owner answers them.

- **D-Q1 (accepted):** Mobile first (Phases 1–3) before Phase 4. R1 dashboard authorization moves into Phase 2.
- **D-Q2 (accepted):** One feature at a time, smallest first: savings-vault → home-overview → financial-literacy → onboarding → debt → notifications → investment-tbill → expense.
- **D-Q3 (accepted):** Phase 0 is a separate pass; owner reviews the refreshed table before code.
- **D-Q4 (accepted):** Proposal-only features are deferred, except account deletion (account-settings-support A1), which closes in Phase 2.
- **D-Q5 (accepted):** Parked decisions stay Blocked; no defaults applied.
- **D-Q6 (accepted):** "Local-done / hosted-pending" counts as done for this run; hosted checks are a separate approved run.
- **D-Q7 (accepted):** Sequential Haiku session per phase; Opus reviews at each phase gate.
- **D-Q8 (accepted):** iOS simulator primary; Android for platform-specific items and at each phase gate.
- **D-Q9 (owner):** Commits happen after the work, not per feature during it.
- **D-Q10 (accepted):** Work on branch `dev` (created 2026-12-08 from the dirty tree). One PR `dev` → `main` at the end.
- **D-Q11 (accepted):** Before Phase 0, existing WIP is committed on `dev` in grouped baseline commits (dashboard, web, mobile, Supabase, docs), each approved by the owner.
- **D-Q12 (accepted):** Commits on `dev` at each phase gate, owner-approved; single PR to `main` at the very end.
- **D-Q14–Q19 (accepted):** Baseline: ignore local junk, agent tooling, root stub package files and video renders; commit content, seed/backup scripts and media sources; clear the old index and commit in 7 area groups (Supabase, mobile source+tests, mobile native config, dashboard, web, docs, root), each approved before it runs.
- **D-Q13 (accepted):** Executor uses ponytail at `full` level. Tests, UI evidence, plan checkbox updates and Codex log rows are mandatory and never trimmed as "extra".
