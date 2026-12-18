# Spending Insights UI Refresh (Budget Module)

## Summary
Refresh the Spending Insights UI to match the provided mockups exactly, with responsive layout and fully functional chart types (bar, line, donut). Implement a shared visual system across the budget module while keeping typography consistent with existing app styles. No new font system or global type scale changes.

## Goals
- Match mock visuals for spacing, hierarchy, and glass styling.
- Provide three functional chart types with toggle.
- Provide time-range selector that updates data aggregation.
- Render category breakdown list with icons, amounts, and percentages.
- Keep layout responsive across device sizes.

## Non-goals
- No new third-party charting library.
- No new font family or global typography system.
- No new category management UI beyond existing navigation.

## Scope
- Primary: `app/budget/insights` screen and new insights UI components.
- Shared: reusable visual patterns for budget module (pill toggles, segmented selector, glass list cards).

## UI Structure
1. **Header**
   - `StandardHeader` with back button.
   - Right-side chart toggle pill with three icons; active icon highlighted.

2. **Summary Block**
   - Label: “Spent”
   - Large amount: total spend for range.
   - Supporting line: average per period and date span.

3. **Chart Area**
   - Swaps between: bar chart, stepped line chart, donut chart.
   - Includes dotted average line and right-side value labels.
   - Bottom x-axis with period labels.

4. **Range Selector**
   - Segmented control: 1W / 1M / 6M / 1Y.
   - Active segment highlighted.
   - Trailing circular “…” button.

5. **By Category**
   - Row with “By Category” + caret and “Manage” action.
   - “Manage” navigates to `/budget/categories`.

6. **Category Cards**
   - Glass cards with rounded corners.
   - Left icon chip uses existing icon + color mapping.
   - Right aligned amount and % of total.

## Data Mapping & Behavior
- **Ranges**
  - 1W: last 7 days of transactions.
  - 1M: last 30 days.
  - 6M: last 6 cycles if available, else last 180 days.
  - 1Y: last 12 cycles if available, else last 365 days.
- **Summary**
  - Total spent for range.
  - Average per period (per week for 1W, per month for 1M/6M/1Y).
- **Charts**
  - Bar: bars per period (month/week) with avg dotted line.
  - Line: stepped line with dot marker at current period.
  - Donut: segments by category share; center shows total.
- **Category List**
  - Sort by spend desc.
  - Percent of total = category spend / total.

## Animations
- Light animations on chart load and on chart-type switch:
  - Bars grow from baseline.
  - Line draws in.
  - Donut arcs sweep in.
- Respect reduced-motion (disable or minimize animation).

## Edge Cases
- No transactions in range: show empty chart state with copy but keep structure.
- <2 periods: line chart renders with a flat segment.
- Total spend = 0: percentages show 0%.

## Technical Notes
- Charts built with `react-native-svg` and `react-native-reanimated`.
- Computation via memoized helpers to avoid extra renders.
- New UI components in `components/features/budget/insights/`.

## Testing
- Unit tests for range aggregation + category breakdown calculations.
- Manual QA on small and large screens.

