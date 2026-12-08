# CW-MOB-03 — Home overview improvements

**Last reviewed:** 2026-11-28  
**Evidence basis:** Current Home route, summary components and upstream stores, plus [current state](CURRENT_STATE.md). See the [source recheck](IMPLEMENTATION_PLAN.md#source-recheck--2026-11-28) for current status and verification limits. No new usability session, device walkthrough or render profile was performed.

## A. Fix existing defects

### A1. Preserve loading/error/stale distinctions for each summary domain — P2

- **Evidence:** Home composes budget, profile/vitals, notification, connectivity and other state domains (app/(tabs)/index.tsx; components/features/home/useHomeScreenState.ts). Current source review did not establish how every partial fetch failure is represented. Source path: `cediwise-mobile-app/app/(tabs)/index.tsx`.
- **User benefit:** Prevents a failed fetch from looking like zero income, no activity or a complete current balance.
- **Approach:** Track freshness/error per summary, keep last-known data visibly stale, and make retry target the failed domain instead of resetting the whole dashboard.
- **Complexity:** M.
- **Dependencies:** Budget/profile/notification store contracts and offline banner.
- **Risks:** More status UI can increase clutter; group errors and avoid false alarm states.
- **Test strategy:** Component/integration cases for cold load, no budget, partial API failure, stale cache, offline recovery and refresh rejection.
- **Priority:** P2 or higher: source confirms unavailable budget totals are rendered as zeros and local budget read failure substitutes an empty state; device reproduction and impact remain unverified.

## B. Refine existing capabilities and workflows

### B1. Establish one primary next action and reduce prompt stacking — P2

- **Evidence:** Home composes onboarding/setup, MoMo state, feedback, unread announcements, a feature-guide card and multiple cards. It already promotes Add expense when eligible, and existing guards prevent some prompt combinations. Prompt competition remains a hypothesis; sync banners are not currently rendered by the Home route.
- **User benefit:** Helps users find the task that improves their finances instead of navigating competing calls to action.
- **Approach:** Prioritize a single primary action by setup/sync/budget status; group secondary notices into a compact inbox/section and define dismissal persistence.
- **Complexity:** M.
- **Dependencies:** Onboarding, budget, MoMo, notification and feedback eligibility state.
- **Risks:** An incorrect priority rule can hide urgent sync or security issues.
- **Test strategy:** Build deterministic state fixtures for first run, complete budget, overdue cycle, pending sync, import disabled and multiple simultaneous alerts; validate with users.
- **Priority:** P2.

## C. Add high-value enhancements

### C1. Add a concise “what changed since last visit” summary — P3

- **Evidence:** Home derives recent expenses and unread announcement state. Its existing What's New card is a feature guide, not a personal change-since-visit summary. User value and reliable event/visit boundaries remain unverified.
- **User benefit:** Makes return visits more useful and reduces time spent reopening multiple tabs.
- **Approach:** Summarize only meaningful changes such as budget sync completion, new entries, cycle rollover and unread product updates, with clear deep links.
- **Complexity:** M.
- **Dependencies:** Stable timestamps, budget queue outcome events, notifications store and deep links.
- **Risks:** Duplicate/noisy summaries or stale events can reduce trust.
- **Test strategy:** Event-to-summary unit tests and navigation tests for cold/warm starts, read state and dismissed summaries.
- **Priority:** P3.

## Requirements to resolve

- What is the single primary action for a user whose budget is already set up?
- Which alerts outrank routine setup and product prompts?
- How fresh must the totals be, and should Home show a last-updated time?
- Which summary cards are core versus contextual?

