# Spending Insights B1: trustworthy data context

**Date:** 2026-12-01  
**Status:** Design approved by the user; implementation not started.  
**Scope:** B1 from `docs/features/spending-insights-cash-flow/IMPROVEMENTS.md`.

## Problem

Spending Insights shows a selected range, total, average, chart, and category breakdown. Users need to know the actual dates, number of transactions, and whether the values reflect verified history. Loading, incomplete history, stale data, and a real zero-spend period must not look alike. Charts also need a text equivalent so meaning is available without relying on color or visual inspection.

## Chosen approach

Use the existing revision-matched server aggregate and budget history coverage. Do not calculate a supposedly complete result from a bounded local transaction window, fetch all history to the device, or add database/API fields for this work.

Only show aggregate figures when all of these hold:

- The signed-in owner and selected range still match the request.
- The aggregate revision matches the current history coverage revision.
- History coverage has a revision and is neither `stale` nor `unverified`. The `partial` state describes the bounded local cache only and does not invalidate a full-range server aggregate at the matching revision.
- There are no pending budget mutations that could make the aggregate stale.
- The server aggregate succeeds for the full selected range at that revision. Local history coverage may be partial because it intentionally caches a shorter window; a matching aggregate revision is the completeness proof for online insight results.

Use the aggregate date-range label for exact selected dates. Before a matching result arrives, keep the existing range selector visible and identify the selected range key; do not infer exact date boundaries from the local transaction array. Derive the transaction count by summing the exact category counts in the aggregate response; this relies on the existing aggregate contract assigning each included transaction to one category group. Capture the client time when the exact aggregate response is accepted and label it consistently as “Insights checked,” not as a sync timestamp. Keep that time unchanged during rerenders or rejected responses. Never infer the count or freshness from the local transaction array or the transient `lastSyncRunEndedAt` marker.

## Screen behavior

- Keep the selected range selector visible in every state. Show exact dates, total, average, and chart only for a verified matching result.
- For verified data, show the transaction count and history check time beside the range context.
- For a verified range with no transactions, show a valid zero-spend state and an empty chart/category state.
- Loading: hide figures and show that history is being checked for the selected range.
- Status precedence is: owner/range mismatch, pending mutation, stale or unverified coverage/revision, active aggregate request, accepted exact aggregate, then aggregate failure/unavailability.
- A relevant pending mutation hides figures and says totals are awaiting verification. Stale coverage or a revision mismatch hides figures and says the history changed and totals need verification. Unverified or missing revision coverage hides figures and says history has not been verified.
- With usable partial or complete coverage but no accepted result, show loading copy while a request is active. If the request fails, hide figures and say a full-range result could not be verified; because local history may be partial, do not show its values as a fallback or claim the device is offline.
- Do not leave a prior result visible after failed verification; keep figures hidden until a later request succeeds.
- On owner or range changes, hide figures from the previous owner/range on the first render after the change. Ignore late results whose owner, range, or revision no longer matches.
- For a verified range with transactions, provide a concise textual chart summary describing the selected period, total, average, and series values, pairing each value with its date or bucket in chronological order. Keep category names and amounts available as text for the donut chart. Avoid duplicate screen-reader announcements by exposing the visual chart or the complete text summary as the primary accessible representation, not both redundantly.
- Preserve the existing visual style and cash-flow feature gate. Do not add new chart libraries or change chart aggregation semantics as part of this work.

## Data flow and failure handling

1. The selected range and current history revision drive the existing aggregate request. The selected range key remains visible while the request is pending.
2. Hide the previously displayed figures immediately if the owner or range changes, the revision changes/disappears, coverage becomes stale/unverified, or a relevant mutation becomes pending. A transition from complete to partial local coverage alone does not invalidate a matching exact aggregate at the same revision. A queued offline mutation remains in the awaiting-verification state until it is resolved.
3. Accept the result only if the user, range, and revision still match; coverage has a usable revision and is not stale/unverified; the server aggregate succeeds for the selected range; and no relevant pending mutation exists. The full-range aggregate at a matching server revision is authoritative even when the local transaction cache covers only a shorter window.
4. Read exact dates and category counts from the accepted aggregate; capture the successful response time locally for the “Insights checked” label. Do not update it during rendering or when rejecting a response.
5. On transport failure or stale revision, keep figures hidden and show the matching unavailable/stale message. Do not keep a last-good figure on screen after failed verification. A later successful request may restore verified data; this screen does not add a new retry or persistence mechanism.

The local source files do not prove that the aggregate RPC is deployed. A missing or incompatible remote function must remain an unavailable state; production readiness requires separate deployment/runtime evidence.

## Affected surface

- `cediwise-mobile-app/app/budget/insights.tsx` — gate and render the verified metadata and distinct status copy.
- `cediwise-mobile-app/components/features/budget/insights/SpendingInsightsCharts.tsx` — provide or connect the concise accessible text summary without removing the visible chart.
- Existing aggregate and coverage types/utilities may be consumed as-is. Modify them only if source review proves the stated contract is insufficient; that would require a scope/design update before changing an API or schema.

The checkout already contains staged and unstaged changes to the insights route and nearby components, plus a large unrelated working set. Implementation must preserve those edits and make only narrow additions to the current file contents.

## Acceptance and verification targets

- A matching exact aggregate shows the selected dates, transaction count, checked time, total, average, and chart summary.
- A matching exact aggregate with no transactions is distinguishable from loading or unavailable history and presents zero spend accurately.
- Stale, unverified, unavailable, pending-mutation, and revision-changed states never expose figures as verified. Partial local history alone does not block a successful exact server aggregate. A partial-to-complete or complete-to-partial transition with an unchanged revision preserves a still-matching accepted aggregate; stale/unverified state, changed/missing revision, or pending mutation hides it.
- For partial or complete local coverage, an active aggregate request shows loading copy; a failed request shows unavailable copy and never falls back to partial local totals. Do not claim the device is offline without a confirmed connectivity signal.
- Switching ranges hides the previous range's figures immediately, keeps the selected range key visible during loading and failure, and ignores a late response for the old range. Switching owners likewise hides the prior owner's figures immediately and ignores their late responses.
- When exact dates are not available because the result is pending or unavailable, the screen shows the selected range key and does not invent date boundaries.
- The count matches all transaction rows represented by the selected range's aggregate categories.
- Screen-reader users receive the date range, total, average, and chronological chart meaning without redundant announcements; color alone does not encode category meaning.
- “Insights checked” changes only after an accepted exact response and remains unchanged on rerender or rejected response.
- Check the layout with larger text sizes. Unit/UI coverage should include exact data, verified zero, range switching, owner switching, late responses, coverage/status transitions, revision mismatch, pending mutation, and aggregate failure; manual accessibility review should include screen reader and non-color interpretation.

These are design acceptance criteria, not evidence that tests or device checks have run. Do not infer remote deployment or runtime behavior from local source.

## Explicit exclusions

- Enabling or changing “Survive the Month” cash flow.
- Full-history downloads or new local history storage.
- Database migrations, aggregate RPC changes, dependencies, and rollout changes.
- Changes to the historical range definitions, forecast assumptions, or unrelated insights affordances.
