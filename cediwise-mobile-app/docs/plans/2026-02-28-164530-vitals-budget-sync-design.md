# Vitals → Budget Sync and UX: Design

Design doc for fixing flashes/glitches, connectivity indication, and skeleton behavior when navigating from vitals to budget. Implementation waits for approval.

---

## 1. Problems Summary

| Area                         | Issue                                                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Reload storm**             | Every `saveBudgetState` emits `BUDGET_CHANGED_EVENT` → `reload()`. Vitals does many writes in sequence → many reloads and visual churn. |
| **No post-vitals awareness** | Budget screen doesn’t know it was opened from vitals; shows content as soon as `isLoading` is false, even while sync is in progress.    |
| **Connectivity**             | `isOnline()` is a one-off fetch; no listener for network changes. Can’t show offline indicator.                                         |
| **Sync vs load**             | `isSyncing` is for manual sync; vitals-triggered sync doesn’t drive it. Budget can’t gate on “setup sync in progress.”                  |

---

## 2. Solutions (Implementation Order)

### 2.1 Defer event emission during vitals setup

- **Goal**: Stop each vitals write from triggering a full budget reload.
- **Approach**:
  - Add `options?: { silent?: boolean }` to `saveBudgetState`. When `silent: true`, skip emitting `BUDGET_CHANGED_EVENT`.
  - In vitals `handleFinish`, pass `silent: true` for all intermediate saves (prefs, setupBudget’s internal persists, addIncomeSource). Emit once at the end by calling `DeviceEventEmitter.emit(BUDGET_CHANGED_EVENT, { userId })` after the last operation.
  - Alternatively: add a `suppressBudgetEmit` flag or batch helper that vitals sets, and `saveBudgetState` checks before emitting. Simpler: just add `silent` to `saveBudgetState` and use it in vitals path.
- **Outcome**: Fewer reloads during vitals completion; less flashing.

### 2.2 Budget screen “post-vitals” mode

- **Goal**: Keep skeleton until initial load + first sync attempt (success or failure) when coming from vitals.
- **Approach**:
  - Vitals navigates with `router.replace("/(tabs)/budget?tour=budget&fromVitals=1")`.
  - Budget screen reads `params.fromVitals === "1"`.
  - While `fromVitals` and (`budget.isLoading` OR `budget.pendingCount > 0` AND first sync not yet attempted): show skeleton.
  - Define “first sync attempted” as: after initial load, we run one `syncNow()` (or equivalent). When that completes (success or fail), set `initialSyncAttempted = true`.
  - Transition to content when: `!budget.isLoading` and (either `budget.pendingCount === 0` OR `initialSyncAttempted`).
- **Outcome**: No flash of partial content during vitals → budget transition; skeleton until ready.

### 2.3 Connectivity listener and offline indicator

- **Goal**: Show offline state in budget header actions; update when network changes.
- **Approach**:
  - Add `@react-native-community/netinfo` to `package.json`.
  - Create `useConnectivity()` hook that subscribes to NetInfo and returns `{ isConnected: boolean }` (or `isConnected | null` while resolving).
  - In budget header actions: when `!isConnected`, show one offline indicator (e.g. “Offline” pill or small red wifi icon) in the actions area. Do **not** add a red wifi icon to each action.
- **Outcome**: Single offline indicator; live updates when network changes.

### 2.4 Unified “initial sync attempted” in useBudget (optional refinement)

- **Goal**: Expose a clear “first sync done” signal for budget screen.
- **Approach**:
  - Add `initialSyncAttemptedRef` or state in `useBudget` that becomes true after the first `syncNow` or queue drain attempt post-load.
  - Or: budget screen runs one `syncNow()` on mount when `fromVitals` and `pendingCount > 0`, then sets local `initialSyncAttempted = true`. Simpler to keep logic in budget screen.
- **Outcome**: Clear gate for “show content” vs “show skeleton.”

---

## 3. Implementation Order

1. **saveBudgetState silent option** — Add `silent`; vitals uses it for intermediate saves; emit once at end.
2. **Vitals navigation** — Add `fromVitals=1` to budget route.
3. **Budget post-vitals skeleton** — When `fromVitals`, show skeleton until load + first sync attempt; then content.
4. **NetInfo + useConnectivity** — Add NetInfo; create hook; use in budget header for one offline indicator.

---

## 4. Files to Touch

- `utils/budgetStorage.ts` — Add `options?: { silent?: boolean }` to `saveBudgetState`; conditional emit.
- `app/vitals/index.tsx` — Use `silent: true` for intermediate saves; add `fromVitals=1` to route; emit once at end.
- `app/(tabs)/budget.tsx` — Read `fromVitals`; skeleton logic; integrate offline indicator in header actions.
- `hooks/useBudget.ts` — Possibly expose `initialSyncAttempted` or run `syncNow` on mount when `fromVitals` (or handle in budget screen).
- `package.json` — Add `@react-native-community/netinfo`.
- **New** `hooks/useConnectivity.ts` — Subscribe to NetInfo; return `isConnected`.

---

## 5. Anti-Patterns to Avoid

- Do **not** add a red wifi icon to each header action.
- Do **not** block vitals navigation until sync; keep offline-first.
- Do **not** use polling for connectivity; use NetInfo.
- Do **not** show skeleton until all retries succeed; end skeleton after first attempt (success or fail).

---

## 6. Out of Scope

- Changing mutation queue or retry semantics.
- Adding NetInfo to other screens (can be done later).
- Changing budget sync logic beyond “first attempt” gating.

---

_Document created: 2026-02-28. Filename timestamp: 164530._
