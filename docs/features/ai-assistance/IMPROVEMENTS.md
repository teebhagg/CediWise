# CW-MOB-12 — AI intelligence improvements

**Last reviewed:** 2026-12-30 (consent and retention defaults only)
**Evidence basis:** CURRENT_STATE.md section 13, local implementation entries in CODEX_LOG.md, and the owner-approved working defaults below. Broader insight generation, rollout flags, dashboard controls, measurement, and hosted/device behavior remain incomplete.

## Goal

Every meaningful user action produces a relevant, correct, personalized recommendation, grounded in the user's own data and in real Ghanaian economic context, and the system improves from what the user does with it. This is a premium growth lever, so it must be measurable.

## Design rules

1. **Code computes, AI explains.** Detection, arithmetic and eligibility are deterministic and tested. The model only words an insight from figures it is given; output with other figures is rejected and a code template is used.
2. **Every action gets an in-app insight; only important ones get a push.** Default push cap: 2 a day per user, with quiet hours, per-type cooldowns and opt-out. A push for every action would cause fatigue and uninstalls. "No useful insight" is a valid result.
3. **No auto-writes.** Recommendations that change data are previewed and confirmed.
4. **Guidance, not regulated advice.** Investment and tax content is educational and shows its source and date.
5. **Privacy first.** Consent, visibility, deletion, and no financial values in analytics or logs.

## Pipeline

`user action → event → code detectors → ranking and notification budget → wording (template or AI) → in-app card / push → feedback → user model`

## A. Foundation and existing defects

| ID | Improvement | Priority |
| --- | --- | --- |
| A0 | Fix background nudge delivery: correct delivery log and cooldown, caller authentication, paging past 500 users, confirm schedules | P0 |
| A1 | Trust contract for every AI function: auth, quota, minimized context, schema validation, redacted logs, retention | P1 |
| B1 | Show what context an answer used and how fresh it is | P2 |
| B2 | Preview and confirm every generated change | P1 |

## B. Intelligence

| ID | Improvement | What it adds | Priority |
| --- | --- | --- | --- |
| D1 | **Action events** | User-scoped event record for expense, budget, income, recurring, debt, vault, SME, MoMo import, lesson, salary and T-bill calculator actions. Offline-queued and idempotent | P1 |
| D2 | **User model** | Per-category baselines over past cycles, payday, income variability, goals, habits. Computed by code | P1 |
| D3 | **Insight engine** | Deterministic detectors: pace vs cycle, category spike, upcoming bill, shortfall, debt opportunity, idle cash, savings progress, SME margin or VAT threshold, logging gap, positive milestones. One shared health score for app and server | P1 |
| D4 | **Instant in-app insight cards** | Shown after each action; on-device for common detectors so it works offline | P1 |
| D5 | **Notification orchestrator** | One owner for all pushes: ranking, daily cap, quiet hours in user time zone, cooldowns, preferences, deduplication, deep links. A failed preference read means do not send | P1 |
| D6 | **Real-world context** | Dashboard-managed table: T-bill rates, BoG policy rate, CPI, fuel and utility tariffs, exchange rate, Ghana calendar (school fees, festive seasons, paydays, tax dates). Each has source, as-of date and expiry; stale values are not used | P2 |
| D7 | **AI wording and conversation** | Paid insights are worded by the model with validation and fallback; chat receives insights, user model and real-world context; weekly briefing | P2 |
| C1 | **What-if tools** | Calculator-backed scenarios the AI explains | P2 |
| D8 | **Feedback learning** | Delivered, opened, acted, dismissed, "not useful"; rank by what this user acts on; mute repeats | P2 |
| D9 | **"What CediWise knows about me"** | View, edit, delete and pause memory and personalization | P1 (ships with D2) |
| D10 | **Premium packaging and measurement** | Free: basic code-written insights. Paid: AI-worded insights, forecasts, weekly briefing, real-world context. Measure action rate, retention against a holdout, upgrades from insight views, push opt-out rate and AI cost per user | P1 |

## Approved working defaults (2026-12-11)

- **Consent and retention (changed by the owner on 2026-12-30):** AI is on by default and the app explains it. Facts and preferences stay until the user removes them; chats and summaries keep the 90-day limit. The original 2026-12-11 default follows. AI processing is off until the user opts in. The consent screen identifies Groq and the context categories, discloses CediWise retention up to 90 days and Groq reliability/abuse access or retention up to 30 days, and provides withdrawal. Withdrawal deletes AI chat history, generated memory, cached analysis, scheduled AI reminders and usage records; cost rows are retained without a user link. This is an implementation choice, not a legal-compliance finding.
- **Provider-cost ceiling:** USD 0.10 per user per calendar month. Requests reserve cost before inference using model-specific rates and conservative prompt/output estimates; usage is settled from provider-reported tokens. Unsupported model identifiers fail closed.
- **Notifications:** maximum two notifications per user-local calendar day; quiet hours 21:00–08:00; existing N-02 48-hour and AI-nudge 72-hour cooldowns; fail closed on preference, consent or ledger errors.
- **Existing access limits:** preserve the current free/budget/SME chat quotas of 5/20/50 daily. No new paid entitlement, price, or rollout is introduced by this source work.
- **Real-world context and advice:** only manually verified, dated and cited official Ghana primary sources; no automated commercial/licensed feeds until separately reviewed. AI remains educational decision support, with no buy/sell directive or model-generated tax determination.

## Still open

- Per-indicator admin ownership, dashboard workflow, and source/licensing review before adding any real-world context feed.
- Feature flags and a centralized notification orchestrator covering app-managed reminders.
- Device acceptance, authenticated provider-backed tests, local database migration/pgTAP, and any hosted verification.
- Product/legal review of final consent and privacy-policy wording before release; no claim of Data Protection Act compliance is made.
