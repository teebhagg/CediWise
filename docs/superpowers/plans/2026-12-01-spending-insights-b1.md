# Spending Insights B1 Implementation Plan

> **For agentic workers:** Use the `superpowers:executing-plans` skill to implement this plan task by task. Keep every existing staged, unstaged, and untracked user change intact.

**Goal:** Show trustworthy date, count, freshness, and accessible chart context on Spending Insights without exposing partial, stale, or failed results as exact totals.

**Architecture:** A pure presentation resolver will combine the selected owner/range, history revision/state, pending mutation count, aggregate request status, and accepted aggregate snapshot. The route will use that view model to hide stale figures and show explicit state copy; an accessible textual chart summary will accompany the visual chart.

**Tech Stack:** Expo Router, React Native, TypeScript, Jest, current Supabase aggregate API.

**Spec:** `docs/superpowers/specs/2026-12-01-spending-insights-b1-design.md`

## Global Constraints

- Use the existing `readBudgetInsights` owner-scoped aggregate and its matching revision; do not add a database/API field, migration, dependency, or new history download.
- Local history `partial` is a bounded-cache state. It does not invalidate an exact server aggregate at the same revision; `stale`, `unverified`, a missing/changed revision, or a relevant pending mutation does.
- Keep previous-owner/range figures hidden immediately when their identity or revision stops matching. Ignore late responses.
- Keep cash-flow disabled and preserve chart range/aggregation semantics.
- Keep visible chart meaning available in chronological text and keep category labels/amounts readable without color.
- Do not stage, commit, push, or alter unrelated files. Git operations require separate explicit approval.
- The user explicitly authorized adding and running the focused presentation tests. Device and hosted checks remain separate evidence.

---

### Task 1: Add a pure presentation resolver and focused unit cases

**Files:**
- Create: `cediwise-mobile-app/utils/spendingInsightsPresentation.ts`
- Create: `cediwise-mobile-app/utils/__tests__/spendingInsightsPresentation.test.ts`

**Interfaces:**
- Consumes `BudgetHistoryCoverage`, `BudgetInsights`, and `InsightsRangeKey`.
- Produces one of `pending`, `stale`, `unverified`, `loading`, `exact`, or `unavailable`, plus the accepted data and exact transaction count only for `exact`; a second pure helper maps non-exact states to status copy.

Define the input and resolver as follows:

```ts
export type InsightsAggregateSnapshot = {
  ownerId: string;
  range: InsightsRangeKey;
  revision: string;
  checkedAt: string;
  value: BudgetInsights;
};

export type InsightsRequestStatus = "loading" | "stale" | "exact" | "unavailable";

export type InsightsPresentationStatus = "pending" | "stale" | "unverified" | "loading" | "exact" | "unavailable";

export function resolveSpendingInsightsPresentation(input: {
  ownerId: string | null;
  range: InsightsRangeKey;
  coverage: BudgetHistoryCoverage | null;
  pendingCount: number;
  requestStatus: InsightsRequestStatus;
  aggregate: InsightsAggregateSnapshot | null;
}):
  | { status: "pending" | "stale" | "unverified" | "loading" | "unavailable" }
  | { status: "exact"; value: BudgetInsights; transactionCount: number; checkedAt: string };

export function getSpendingInsightsStatusCopy(
  status: Exclude<InsightsPresentationStatus, "exact">,
  range: InsightsRangeKey,
): string;

export function buildSpendingInsightsChartSummary(value: BudgetInsights): string;
```

- [x] **Step 1: Add unit cases for the resolver.** Build fixtures with one exact `BudgetInsights` response, two category counts, a matching revision, and both `partial` and `complete` coverage states. Cover:
  - exact result returns the same data and the sum of category counts;
  - verified empty response returns `exact` with count `0`;
  - a relevant pending mutation wins over an otherwise exact result or active request;
  - stale coverage/request wins over an otherwise exact result or active request;
  - unverified or missing revision coverage returns `unverified`;
  - partial-to-complete and complete-to-partial coverage changes with the same revision preserve the exact result;
  - a changed/missing revision, different owner, or different range never returns exact data;
  - an unmatched prior snapshot with a new request returns `loading`, while an unavailable request returns `unavailable`;
  - a partial local cache with a failed request returns `unavailable`, never local totals.

Use this fixture pattern for the exact, pending, stale, and late-range cases:

```ts
const value: BudgetInsights = {
  revision: "8", granularity: "cycle",
  series: { labels: ["May", "Jun"], values: [40, 60], maxValue: 60, avgValue: 50 },
  totalSpent: 100, spentWindowSpanDays: 61, averageLabel: "average per cycle",
  dateRangeLabel: "May 1 - Jun 30",
  categoryBreakdown: [
    { name: "Food", categoryId: "food", icon: null, colorIndex: 0, amount: 70, count: 2, percent: 70 },
    { name: "Transport", categoryId: "transport", icon: null, colorIndex: 1, amount: 30, count: 1, percent: 30 },
  ],
};
const coverage = { revision: "8", windowStart: "2026-01-01T00:00:00.000Z", windowEnd: "2026-07-01T00:00:00.000Z", state: "partial" as const };
const aggregate = { ownerId: "owner-a", range: "6M" as const, revision: "8", checkedAt: "2026-12-01T12:00:00.000Z", value };
const input = { ownerId: "owner-a", range: "6M" as const, coverage, pendingCount: 0, requestStatus: "exact" as const, aggregate };
expect(resolveSpendingInsightsPresentation(input)).toEqual({ status: "exact", value, transactionCount: 3, checkedAt: aggregate.checkedAt });
expect(resolveSpendingInsightsPresentation({ ...input, pendingCount: 1 })).toEqual({ status: "pending" });
expect(resolveSpendingInsightsPresentation({ ...input, coverage: { ...coverage, state: "stale" } })).toEqual({ status: "stale" });
expect(resolveSpendingInsightsPresentation({ ...input, aggregate: { ...aggregate, range: "1Y" }, requestStatus: "loading" })).toEqual({ status: "loading" });
```
- [x] **Step 2: Run only the new focused test file.** The initial red run was completed before implementation.

  Run from `cediwise-mobile-app/`:

  ```sh
  npm test -- --runInBand utils/__tests__/spendingInsightsPresentation.test.ts
  ```

- [x] **Step 3: Implement the resolver.** Apply precedence in this order: pending mutation; stale coverage or stale request; missing revision or unverified coverage; exact only when owner, range, aggregate revision, and current coverage revision all match; loading when a request is active or an old snapshot no longer matches; unavailable otherwise. Permit both `partial` and `complete` coverage when their revision remains current.

  ```ts
  if (input.pendingCount > 0) return { status: "pending" };
  if (input.coverage?.state === "stale" || input.requestStatus === "stale") return { status: "stale" };
  if (!input.coverage?.revision || input.coverage.state === "unverified") return { status: "unverified" };
  const matches = input.aggregate?.ownerId === input.ownerId && input.aggregate.range === input.range &&
    input.aggregate.revision === input.coverage.revision;
  if (input.requestStatus === "exact" && matches && input.aggregate) {
    return { status: "exact", value: input.aggregate.value,
      transactionCount: input.aggregate.value.categoryBreakdown.reduce((sum, item) => sum + item.count, 0),
      checkedAt: input.aggregate.checkedAt };
  }
  if (input.requestStatus === "loading" || input.requestStatus === "exact") return { status: "loading" };
  return { status: "unavailable" };
  ```

- [x] **Step 4: Add and test `getSpendingInsightsStatusCopy(status, range)`.** Define copy for all five non-exact states.

  ```ts
  const messages: Record<Exclude<InsightsPresentationStatus, "exact">, string> = {
    pending: `Spending changes are waiting to sync. Totals for ${range} are hidden until verified.`,
    stale: `History for ${range} changed. Totals are hidden until verified again.`,
    unverified: `History for ${range} has not been verified.`,
    loading: `Checking spending history for ${range}…`,
    unavailable: `A full result for ${range} could not be verified. Totals are hidden.`,
  };
  return messages[status];
  ```
- [x] **Step 5: Rerun the focused test file and confirm all cases pass.** 21 tests passed.

**Acceptance:** Only an accepted snapshot for the current owner, selected range, and usable history revision can expose totals. The transaction count is the sum of exact aggregate category counts. The resolver does not create or update timestamps.

### Task 2: Integrate explicit states and stable checked time in the route

**Files:**
- Modify: `cediwise-mobile-app/app/budget/insights.tsx`
- Use: `cediwise-mobile-app/utils/spendingInsightsPresentation.ts`

**Interfaces:**
- The route stores `checkedAt` on `serverInsights` only when the matching request result is accepted.
- The route derives displayed values and status copy from `resolveSpendingInsightsPresentation`.

- [x] **Step 1: Extend the presentation tests** for owner/range mismatch, pending mutation during loading, stable revisions across coverage transitions, and rejected results.
- [x] **Step 2: Run the focused presentation test file.**
- [x] **Step 3: Capture `checkedAt` only inside the guarded success path.** The path confirms the effect is active, the owner is unchanged, and the returned revision matches the requested revision. Late results are ignored.

  ```ts
  if (!cancelled && user?.id === ownerId && result.revision === revision) {
    setServerInsights({ ownerId, range, revision, value: result, checkedAt: new Date().toISOString() });
    setInsightsStatus("exact");
  }
  ```

- [x] **Step 4: Derive displayed insights from the resolver.** Request state is associated with owner, range, and revision; only matching exact presentation is rendered.

  ```ts
  const presentation = resolveSpendingInsightsPresentation({
    ownerId: user?.id ?? null, range, coverage: budget.historyCoverage ?? null,
    pendingCount: budget.pendingCount, requestStatus: insightsStatus, aggregate: serverInsights,
  });
  const hasExactInsights = presentation.status === "exact";
  ```

- [x] **Step 5: Keep the range selector visible and render status copy for every non-exact state.** Exact dates, count, checked time, totals, and chart are gated by exact presentation.
- [x] **Step 6: Rerun the focused presentation test file and confirm all cases pass.** 21 tests passed.

**Acceptance:** No result from a prior owner/range/revision appears as current. A failed request does not retain a last-good total. A stable revision with `partial` local cache can still show a matching exact server aggregate.

### Task 3: Add a readable chart summary and verify the UI contract

**Files:**
- Modify: `cediwise-mobile-app/app/budget/insights.tsx`
- Modify if needed: `cediwise-mobile-app/components/features/budget/insights/SpendingInsightsCharts.tsx`
- Extend: `cediwise-mobile-app/utils/__tests__/spendingInsightsPresentation.test.ts`

**Interfaces:**
- `buildSpendingInsightsChartSummary(value: BudgetInsights): string` returns a concise summary from the exact range label, total, average label/value, and series labels/values.
- The summary pairs each series value with its period in chronological order.

- [x] **Step 1: Add formatter cases** for empty and multi-bucket series; assert that labels and values remain paired and in source order.
- [x] **Step 2: Run the focused formatter tests.**
- [x] **Step 3: Implement the formatter using the existing currency formatter.** It uses only server aggregate labels and values.

  ```ts
  const points = value.series.labels.map((label, index) =>
    `${label}: ₵${formatCurrency(value.series.values[index] ?? 0)}`,
  );
  return `Spending from ${value.dateRangeLabel}. Total ₵${formatCurrency(value.totalSpent)}. ` +
    `Average ₵${formatCurrency(value.series.avgValue)} ${value.averageLabel}. ` +
    `By period, in order: ${points.join("; ")}.`;
  ```

- [x] **Step 4: Render the summary with the exact chart data.** The chart is hidden from assistive tech and an adjacent chronological text summary is shown.

  ```tsx
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <SpendingInsightsChart {...chartProps} />
  </View>
  <Text accessibilityRole="text">{accessibleSummary}</Text>
  ```
- [x] **Step 5: Run the focused test file.** 21 tests passed; targeted ESLint passed.
- [ ] **Step 6: Manually review the screen with VoiceOver/TalkBack and larger text.** Device behavior remains unverified.

**Acceptance:** Verified values have one clear chronological text equivalent, category names/amounts remain readable, and assistive technology does not depend on chart colors or receive redundant announcements.

## Self-review

- Spec sections map to Tasks 1–3: revision/status correctness, selected range, transaction count, checked time, valid zero, owner/range transition handling, chart summary, and accessibility.
- No migrations, API changes, dependencies, cash-flow changes, or unrelated refactors are included.
- Focused unit tests and targeted ESLint passed. VoiceOver/TalkBack, simulator/device behavior, remote RPC availability, deployment, and production behavior remain unverified.
