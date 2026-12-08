## Spending Insights Improvements – Requirements

### 1. Context & Objectives

The current Spending Insights feature (mobile app) provides bar, line, and donut charts with a time‑range selector and category breakdown list. The first version shipped a visually rich experience but has several shortcomings in:

- **Data semantics** (what each range and “average” actually means)
- **Labeling & copy** (how that meaning is communicated)
- **Screen‑size adaptability** (x‑axis labels and layout on small devices)
- **UX affordances** (buttons and carets that look interactive but do nothing)
- **Empty states & accessibility**

**Primary objective:** make Spending Insights **trustworthy, readable, and adaptive across screen sizes**, without changing the core visual style or introducing new chart libraries.

**Success criteria (high‑level):**

- For any range (1W, 1M, 6M, 1Y), a user can answer:
  - “What time window am I looking at?”
  - “What does each bar/point represent?”
  - “What does ‘average’ mean here?”
- Axis labels never overflow or become unreadable on small screens or with many data points.
- All visible affordances (toggles, “More”, carets) behave meaningfully.
- Charts have clear empty states and basic screen‑reader support.

---

### 2. Current Behavior (Reference)

#### 2.1. Time ranges and series

Implementation reference: `cediwise-mobile-app/components/features/budget/insights/insightsData.ts`.

- **Ranges**: `InsightsRangeKey = '1W' | '1M' | '6M' | '1Y'`.
- **Series** (`InsightsSeries`):
  - `labels: string[]` – x‑axis labels (e.g. days, weeks, months).
  - `values: number[]` – aggregated spend per bucket.
  - `maxValue`, `avgValue`.
- **Current series builders**:
  - `buildDailySeries(now, tx)` → 7 daily buckets, labels = weekday names.
  - `buildWeeklySeries(now, tx)` → 4 weekly buckets, labels = end date (e.g. `Mar 10`).
  - `buildMonthlySeries(now, tx, count)` → `count` monthly buckets, labels = month name.
  - `buildCycleSeries(cycles, tx, count)` → last `count` cycles, labels = cycle start month.
  - `buildBiMonthlySeries(now, tx)` → 6 bi‑monthly buckets, labels like `Jan/Feb`.
- **Current mapping in `buildInsightsRangeData`**:
  - `1W` → `buildDailySeries` (7 days).
  - `1M` → `buildWeeklySeries` (4 x 7‑day buckets).
  - `6M`:
    - If ≥6 cycles: `buildCycleSeries` (6 cycles).
    - Else: `buildMonthlySeries` (6 months).
  - `1Y` → `buildBiMonthlySeries` (6 groups of 2 months).
- **Average label** is currently hard‑coded:
  - `averageLabel = range === '1W' ? 'avg. per week' : 'avg. per month'`.

#### 2.2. Range filtering for category breakdown

- `getRangeTransactions(range, cycles, transactions, now)`:
  - For `6M`/`1Y` with enough cycles: filters transactions whose `cycleId` is in the selected cycles.
  - Otherwise: filters by **day count**:
    - `1W`: last 7 days.
    - `1M`: last 30 days.
    - `6M`: last 180 days.
    - `1Y`: last 365 days.
- Category breakdown is then computed from this filtered set and sorted by amount.

#### 2.3. Charts & layout

Implementation reference: `cediwise-mobile-app/components/features/budget/insights/SpendingInsightsCharts.tsx`.

- **Chart types**: `'bar' | 'line' | 'donut'` (`SpendingInsightsChart`).
- **Dimensions**:
  - `CHART_HEIGHT = 190`.
  - `chartWidth = windowWidth - 40`.
  - `plotWidth = chartWidth - rightPadding` with a minimum of 120.
- **Axes / labels**:
  - Y‑axis labels use `formatAxisValue` (`1.2k`, `123.45`, etc.) with no currency symbol.
  - X‑axis labels computed via `getLabelLayout(count, plotWidth)`:
    - Fixed `barWidth = 35`.
    - Spacing and `horizontalPadding` inferred from `plotWidth` and `count`.
    - `labelWidth = Math.max(12, barWidth + barSpacing)`.
  - `BarLabels` and `LineLabels` absolutely position labels at the precomputed `centers`, with no density control or clamping based on `plotWidth`.
- **Donut chart**:
  - Uses `react-native-svg` + `reanimated` to draw animated arcs.
  - Segments correspond to `categoryBreakdown` with per‑category colors.
  - Center label shows “Spent” and total for the current range.

#### 2.4. Screen & UX behavior

Implementation reference: `cediwise-mobile-app/app/budget/insights.tsx`.

- Header: `ExpandedHeader` titled “Spending Insights”, `collapsedTitle` is currently an empty string.
- Header actions: `InsightsChartToggle` to switch bar / line / donut.
- Summary:
  - “Spent” label.
  - Large total amount (for selected range).
  - Green subline: `₵{avg} {averageLabel} · {dateRangeLabel}`.
- Range: `InsightsRangeSelector` with `1W / 1M / 6M / 1Y` and a trailing “…” button (`onMorePress` is a no‑op).
- Category section:
  - Heading row: “By Category ⌄” + “Manage” (navigates to `/budget/categories`).
  - List: `CategoryBreakdownRow` for each category.
  - Empty state string when there are no breakdown rows.
- Accessibility:
  - Animations respect `reduceMotion`; no explicit screen‑reader labels or legends for charts.

---

### 3. Problems & Gaps

#### 3.1. Data semantics & labeling

- **Mismatch between series aggregation and “avg.” labels**:
  - `1W`:
    - Series is **per day** (7 points), but label says **“avg. per week”**.
  - `1M`:
    - Series is **per 7‑day bucket** (4× weekly), but label says **“avg. per month”**.
  - `1Y`:
    - Series uses **bi‑monthly** buckets, but label still says **“avg. per month”**.
- **Spec vs implementation divergence**:
  - Original spec (2026‑03‑11) describes:
    - 1W: last 7 days.
    - 1M: last 30 days.
    - 6M: last 6 cycles or last 180 days.
    - 1Y: last 12 cycles or last 365 days.
  - Implementation partially follows this via `getRangeTransactions`, but series builders use different bucketization (especially for 1M and 1Y).
- **Users cannot infer period meaning** from the UI alone:
  - There is no explanation of whether a bar is “one day”, “one week”, “one cycle”, or “two months”.

#### 3.2. Screen‑size adaptability & label overflow

- X‑axis labels are absolutely positioned with a **fixed bar width**, static `labelWidth`, and no throttling.
- On smaller screens or with many points:
  - Labels can overlap or extend beyond chart edges.
  - Truncation via `numberOfLines={1}` doesn’t prevent visual crowding.

#### 3.3. UX affordances & behavior

- “More” button on `InsightsRangeSelector` is visually prominent but currently does nothing.
- “By Category ⌄” includes a caret suggesting expand/collapse, but the row is static.
- `collapsedTitle` is empty, so the user loses context when scrolled past the header.

#### 3.4. Donut & category linkage + empty states

- Donut segments and category rows share color, but the mapping is only implied; there is no mini‑legend or explicit link.
- Chart empty states rely on absence of data but do not show a clear message overlay:
  - When there are no relevant transactions, the user may see an empty or near‑empty chart without understanding why.
- When `totalSpent = 0`, a donut with zero‑length segments is not explicitly handled as a “no activity” state.

#### 3.5. Accessibility

- No `accessibilityLabel` summaries for charts:
  - Screen‑reader users cannot get “total, average, highest bucket” from the chart.
- Color and subtle line styles are the only encoding for “average line” vs baseline:
  - Users with low vision or color‑vision deficiencies may not distinguish them.
- Axis text sizes (`text-xs`) may be too small on some devices.

#### 3.6. Performance (future risk)

- Series builders repeatedly `filter` the transactions array for each bucket; acceptable now but could degrade with large histories on low‑end devices.

---

### 4. Goals & Non‑Goals

#### 4.1. Goals

- **Clarify semantics**:
  - Each range has a well‑defined time window and bucket size.
  - “Average” labels consistently reflect the aggregation period.
- **Improve responsive behavior**:
  - X‑axis labels automatically adjust density and width to avoid overflow on all supported device widths.
- **Tighten UX affordances**:
  - All visible buttons and carets perform meaningful, coherent actions (or are removed).
- **Strengthen donut–category connection and empty states**:
  - Users immediately understand which donut slice corresponds to which category.
  - “No data” situations are clearly communicated for any range/chart type.
- **Upgrade accessibility**:
  - Provide concise screen‑reader summaries for charts.
  - Avoid color‑only signals for critical information.
- **Keep performance acceptable** given typical mobile device constraints.

#### 4.2. Non‑Goals

- Introducing new charting libraries or navigation frameworks.
- Implementing custom or arbitrary date ranges beyond the existing four presets.
- Re‑designing the overall visual style or typography system of the app.

---

### 5. Functional Requirements

#### 5.1. Time range semantics & aggregation rules

For each `InsightsRangeKey`, define the **canonical semantics** and update code + copy to match.

##### 5.1.1. 1W (Last week)

- **Window**: last 7 calendar days, inclusive of “today”.
- **Series**:
  - 7 buckets, one per day.
  - X‑axis labels: weekday abbreviations (e.g. Mon, Tue), or short date where appropriate.
- **Average label**:
  - Text: `avg. per day`.
  - Value: `totalSpent / 7` (or `values.length` if a subset of days is used).

##### 5.1.2. 1M (Last month)

- **Window**: last 30 calendar days.
- **Series**:
  - Grouped into 4 weekly buckets (each roughly 7 days).
  - X‑axis labels: end‑date shorthand (e.g. `Mar 10`) as today’s code does, or “W1/ W2/ W3/ W4”.
- **Average label**:
  - Text: `avg. per week`.
  - Value: `totalSpent / numberOfWeeklyBuckets` (typically 4).

##### 5.1.3. 6M (Last six cycles or six months)

- **Preferred behavior**:
  - **If there are ≥6 budget cycles**:
    - Window: last 6 cycles.
    - Series: 6 buckets, one per cycle.
    - X‑axis labels: month of `cycle.startDate` (e.g. `Jan`, `Feb`).
    - Average label: `avg. per cycle`.
  - **Fallback behavior** (insufficient cycles):
    - Window: last 6 calendar months.
    - Series: 6 buckets, one per month.
    - X‑axis labels: month names.
    - Average label: `avg. per month`.

##### 5.1.4. 1Y (Last year)

- **Window**: last 12 calendar months.
- **Series**:
  - 12 buckets, one per month (replace bi‑monthly grouping), OR explicitly adopt bi‑monthly buckets but then label accordingly.
  - X‑axis labels: abbreviated month names (`Jan`, `Feb`, …). If density is too high, see 5.2 (adaptive labels).
- **Average label**:
  - If 12 monthly buckets: `avg. per month`.
  - If 6 bi‑monthly buckets: `avg. per 2 months`.

##### 5.1.5. Category breakdown alignment

- **Requirement**:
  - For each range, the category breakdown should represent **exactly the same overall window** used for the chart:
    - 1W → last 7 days.
    - 1M → last 30 days.
    - 6M → last 6 cycles or last 6 months.
    - 1Y → last 12 months (or 6× 2‑month windows).
- This is already mostly true via `getRangeTransactions`, but must be verified and kept in sync with any changes to series builders.

#### 5.2. Screen‑size adaptive axis labels

**Goal**: For any `plotWidth` and `count` of data points, X‑axis labels:

- Do not overlap each other.
- Do not extend beyond the chart’s left/right edges.
- Remain legible on small phones and tablets.

##### 5.2.1. Adaptive label density

- Introduce a responsive labeling strategy in `BarLabels` and `LineLabels`:
  - Define a minimum label footprint, e.g. `MIN_LABEL_WIDTH = 40` (in px).
  - Compute `maxLabelsThatFit = floor(plotWidth / MIN_LABEL_WIDTH)`, with a minimum of 1.
  - Compute `step = max(1, ceil(count / maxLabelsThatFit))`.
  - Only render labels where `index % step === 0`.
- For extreme cases (e.g. `count > 20` or `maxLabelsThatFit === 1`):
  - Optionally render only:
    - First label.
    - Last label.
    - One middle label (if desired).

##### 5.2.2. Responsive label width and positions

- Update `getLabelLayout(count, plotWidth)` to:
  - Compute `barWidth` as a function of `plotWidth` and `count`, not fixed at 35.
    - Example: `barWidth = clamp(10, 35, (plotWidth * 0.7) / count)`.
  - Maintain minimum spacing between bars (`barSpacing >= 5`) but shrink spacing if necessary to fit all bars within `plotWidth`.
- In `BarLabels` and `LineLabels`:
  - When computing the `left` position, **clamp** it:
    - `left = max(0, min(left, plotWidth - labelWidth))`.
  - Ensure `labelWidth` is derived from the adaptive `barWidth` and spacing.

##### 5.2.3. Label text normalization

- Continue to use concise label strings:
  - `Mon`, `Tue`, etc. for daily.
  - `Jan`, `Feb` for monthly.
  - Short dates (`Mar 10`) or “W1–W4” for weekly buckets.
- Avoid long, localized date formats that increase overflow risk.

#### 5.3. UX behavior & affordances

##### 5.3.1. Header behavior

- `ExpandedHeader` must use a non‑empty `collapsedTitle`:
  - Value: “Spending Insights” (localized in the future).
- When scrolled, the user should always see some title text to maintain context.

##### 5.3.2. Range selector “More” button

- The “…” button in `InsightsRangeSelector` must perform a visible action.
- Minimum acceptable behavior:
  - Open a bottom sheet or modal that:
    - Explains what each range means (“1M: last 30 days grouped by week”, etc.), or
    - Presents a short list of “More options” (even if some are marked “coming soon”).
- The interaction should be non‑blocking and dismissible.
- Future scope (optional): custom date ranges, export/share options.

##### 5.3.3. “By Category ⌄” heading

- Decide one of:
  - **Option A (simple)**:
    - Remove or replace the caret so the heading does not suggest expand/collapse.
  - **Option B (interactive)**:
    - Make the entire heading row tappable.
    - Tapping toggles `showCategoryList` boolean state.
    - When collapsed:
      - Hide the category list.
      - Keep the header visible.
      - Optionally show a summary (“Top category: Food ₵X (Y%)”).
    - Visually indicate state (e.g. caret rotation).
- Chosen behavior should be documented and implemented consistently.

##### 5.3.4. Chart helper text

- Add static or contextual helper text near the chart area, such as:
  - “Bar and line charts show how your spending changes over time.”
  - “The donut chart shows how your spending is split across categories.”
- This copy should be short, optional to read, and should not clutter the UI.

#### 5.4. Donut & category linkage + empty states

##### 5.4.1. Donut–category visual linkage

- Ensure the **same color** mapping is used for donut segments and category rows (already true, but must be preserved).
- Optionally introduce:
  - A mini‑legend of top N categories under the donut (color chip + name + percent).
  - Slightly larger or emphasized color chip for categories present in the donut.

##### 5.4.2. Empty / zero‑spend states

- When the selected range has **no transactions**:
  - Charts (bar, line, donut) must show a clear empty state overlay:
    - Example: “No spending in this period yet. Try a different range or add transactions.”
  - The axes may still render, but the overlay should dominate visually.
- When `totalSpent === 0`:
  - The donut should not attempt to draw arcs of length zero; instead:
    - Render a neutral, low‑opacity ring or nothing, and
    - Show the empty state message.
- For the category list:
  - Update the empty state message to include the active range concept:
    - Example: “No spending in this period. Add expenses or pick a different range.”

#### 5.5. Accessibility requirements

##### 5.5.1. Screen‑reader summaries

- Each chart type (bar, line, donut) must expose a concise `accessibilityLabel` (or equivalent) summarizing:
  - Range and window (e.g. “last 6 months”).
  - Total spent.
  - Average per period.
  - Highest bucket value and, if feasible, its label.
- Example label:
  - “Spending chart for last 6 months. Total spent ₵1,200, average per month ₵200, highest month ₵300 in March.”

##### 5.5.2. Avoid color‑only signals

- The meaning of the green dashed line (average) must be communicated via text or legend, not color alone.
  - Example: a small legend line under the chart: “Green dashed line is your average.”
- Any future use of color to encode important semantics must have a text or structural counterpart.

##### 5.5.3. Typography

- Verify that axis labels and helper text respect the app’s Dynamic Type / font scaling behavior where applicable.
- Avoid shrinking text below legible sizes on typical target devices; prefer hiding or thinning labels instead of making them too small.

#### 5.6. Performance requirements (guardrails)

- For typical usage (up to a few thousand transactions spanning 12–18 months):
  - Switching ranges or chart types should feel instantaneous (< 100ms data recompute on mid‑range devices).
- If profiling reveals bottlenecks:
  - Introduce pre‑filtering of transactions to the active range window before bucketing.
  - Consider memoizing bucketed aggregates by (range, nowWindowKey) if needed.

---

### 6. Technical Constraints & Guidelines

- **No new chart libraries**; continue using `react-native-svg` and `reanimated`.
- **No breaking changes** to public types used elsewhere (`InsightsSeries`, `InsightsRangeData`, etc.) without explicit refactoring.
- Maintain compatibility with:
  - Existing `useBudgetScreenState` data structures.
  - Existing navigation routes (e.g. `/budget/categories`).
- All new logic must be unit‑testable (especially:
  - Aggregation logic in `insightsData.ts`.
  - Adaptive label selection given `plotWidth` and `count`).

---

### 7. Acceptance Criteria

#### 7.1. Data semantics & copy

- [ ] For each range, the source of truth (this doc + code comments) clearly states the time window and bucket period.
- [ ] `averageLabel` strings match the period used for aggregation (day, week, cycle, month, or 2‑month).
- [ ] `dateRangeLabel` and range helper copy correctly describe the viewed window.

#### 7.2. Responsiveness & layout

- [ ] On small phones, x‑axis labels do not overlap or run off screen for any supported range.
- [ ] On large phones/tablets, labels remain readable and well‑spaced.
- [ ] Adding more data points (e.g. 12 months) does not cause layout breakage.

#### 7.3. UX & interactions

- [ ] Header shows a non‑empty collapsed title when scrolling.
- [ ] The “More” button performs a visible, useful action (or communicates “coming soon” clearly).
- [ ] The “By Category” heading either:
  - A) No longer suggests interaction, or
  - B) Correctly expands/collapses the list when tapped.

#### 7.4. Donut, categories, and empty states

- [ ] Users can easily connect donut segments to category rows (colors match; optional legend present if implemented).
- [ ] When there is no data in a range, charts display a clear empty state message.
- [ ] When total spending is zero, donut behaves as a defined “no activity” state, not a broken chart.

#### 7.5. Accessibility & performance

- [ ] Screen‑reader users can obtain a spoken summary of each chart (range, total, average, highest bucket).
- [ ] The meaning of the average line is readable without relying on color alone.
- [ ] Range switches and chart toggles remain smooth on representative test devices with realistic data volumes.

---

### 8. Implementation Phasing (Proposal)

1. **Phase 1 – Semantics & Copy**
   - Align aggregation logic and average labels per range.
   - Update summary line and helper text.
2. **Phase 2 – Adaptive Labels & Layout**
   - Implement responsive label density and positioning.
   - Verify behavior on small and large screen sizes.
3. **Phase 3 – UX Affordances**
   - Wire “More” button.
   - Fix “By Category” heading behavior.
   - Add helper text for chart types.
4. **Phase 4 – Empty States & Donut Linkage**
   - Implement explicit empty states.
   - Enhance donut–category connection and optional mini‑legend.
5. **Phase 5 – Accessibility & Perf Polish**
   - Add screen‑reader labels and legends.
   - Profile and optimize data bucketing if needed.

> Once this requirements document is approved, we will implement the changes in the phases above, starting with Phase 1 and 2, and adjust scope based on feedback.

