## Feature Requirement: Zustand-based State Management for CediWise Mobile

### 1. Problem Statement

The current CediWise mobile app uses a mix of React Context, custom hooks, and direct AsyncStorage access for application state. The most complex domain, budgeting, is modeled via the `useBudget(userId)` hook, which:

- Creates a separate in-memory state instance per call site.
- Treats AsyncStorage as the primary source of truth (`loadBudgetState/loadBudgetQueue`) and reloads from storage whenever state changes.
- Uses `DeviceEventEmitter` and a custom `BUDGET_CHANGED_EVENT` to keep multiple `useBudget` instances loosely in sync.

Other domains (debts, recurring expenses, profile vitals, notifications, tour flags, feature flags) each use their own patterns for caching and persistence, many also backed by AsyncStorage.

This leads to:

- **Redundant work**: multiple components independently hydrate the same data from AsyncStorage.
- **Complex cross-screen sync**: correctness depends on `BUDGET_CHANGED_EVENT` wiring and every screen/hooks subscribing correctly.
- **Inconsistent persistence patterns**: different domains use different conventions for AsyncStorage keys and cache lifecycles.
- **Overgrown screen hooks**: `useBudgetScreenState` in particular mixes global domain state, derived state, and large amounts of view-local UI state in a single, hard-to-maintain hook.

We want a clearer, more predictable state model that:

- Centralizes domain state per feature in a single in-memory store.
- Uses AsyncStorage as persistence, not as the live source of truth.
- Simplifies cross-screen synchronization and reduces AsyncStorage chatter.
- Provides a clear boundary between global domain state and local UI state.

### 2. Goals and Non-Goals

#### 2.1 Goals

- **G1 — Single in-memory source of truth for budget**  
  Introduce a Zustand store that holds the entire budget domain (state + queue + derived totals + sync status) so that all screens read from one shared in-memory store rather than maintaining multiple `useBudget` instances.

- **G2 — AsyncStorage as persistence layer**  
  Shift the model from “AsyncStorage is the source of truth” to “Zustand store is the source of truth, persisted to AsyncStorage”. AsyncStorage should be used to hydrate the store on app start and to persist changes, not as the primary place components read live data from.

- **G3 — Simplified cross-screen sync**  
  Remove the need for `BUDGET_CHANGED_EVENT` and `DeviceEventEmitter` for budget syncing by ensuring all consumers read directly from the same store. Cross-screen updates should be automatic via React reactivity, not manual event-based reloads.

- **G4 — Preserve existing business behavior**  
  Maintain the current business logic for budgeting, including queueing, Supabase syncing, tax calculations, cycle computation, and reallocation behavior. The Zustand migration is primarily an architectural re‑hosting of state, not a business rules change.

- **G5 — Provide a clear “what belongs in the store” guideline**  
  Document and enforce that only domain data and derived aggregates live in the store, while view-level UI state (modals, forms, filters, accordions, etc.) remains local to screens or small hooks.

#### 2.2 Non-Goals

- **NG1 — Replacing AuthContext**  
  `AuthContext` and its SecureStore-backed persistence remain as-is. We may later wrap some auth state in a store if needed, but this project does not aim to move auth into Zustand.

- **NG2 — Centralizing all app state**  
  We are not migrating every small piece of state into global stores. Purely local UI state must remain local to avoid unnecessary coupling.

- **NG3 — Rewriting budget business logic**  
  We will avoid altering calculators, sync engines, and core utility functions except where needed for wiring into the new store. Any logic changes must be explicitly called out and tested.

- **NG4 — Introducing Redux**  
  Redux is intentionally out of scope. Zustand is chosen for its lower ceremony and compatibility with current patterns.

### 3. In-Scope Domains and Phasing

#### Phase 1 (MVP) — Budget Store

In scope:

- Budget domain:
  - `BudgetState` and `BudgetQueue` (currently persisted via `budgetStorage.ts`).
  - Derived aggregates (`totals`, active cycle, cycle window, etc.).
  - Sync-related flags (`isLoading`, `isSyncing`, `retryIn`, `lastSyncRunEndedAt`, `pendingCount`).
  - Mutations and side effects that `useBudget` exposes today (setup, income/category/transaction operations, cycle changes, queue management, sync/hydrate helpers).

Out of scope for Phase 1 (but future candidates):

- Debts: currently implemented in `useDebts` with its own AsyncStorage cache + Supabase backing.
- Recurring expenses: `useRecurringExpenses` with AsyncStorage + Supabase.
- Profile vitals, tour storage, notifications scheduling metadata, feature flags, category icon storage.

#### Phase 2 (Optional Follow-up) — Debts & Recurring Expenses

- Introduce dedicated Zustand stores (`useDebtStore`, `useRecurringExpenseStore`) reusing the same architectural patterns defined for budget.
- Align AsyncStorage usage, caching lifecycles, and Supabase integration across these stores.

#### Phase 3 (Optional, Later) — Smaller Persistence Utilities

- Evaluate whether small, low-frequency features (tour storage, feature flags, profile vitals cache, notification metadata) benefit from being consolidated into small Zustand stores or whether they remain better as simple async utilities.

### 4. Target Architecture

#### 4.1 Budget Store (`useBudgetStore`)

Introduce a new Zustand store that:

- Lives in a dedicated module (e.g. `stores/budgetStore.ts`).
- Exposes a strongly typed interface that is intentionally close to `UseBudgetReturn` today, to reduce friction when migrating call sites.

**Shape (conceptual):**

- **State**
  - `userId: string | null`
  - `state: BudgetState | null`
  - `queue: BudgetQueue | null`
  - `isLoading: boolean`
  - `isSyncing: boolean`
  - `lastSyncRunEndedAt: number | null`
  - `retryIn: number | null`
  - `pendingCount: number`
  - `cycle: { startDate: string; endDate: string } | null`
  - `activeCycle: BudgetCycle | null`
  - `totals: { monthlyNetIncome: number; needsLimit: number; wantsLimit: number; savingsLimit: number; spentByBucket: Record<BudgetBucket, number> } | null`

- **Actions**
  - Initialization / hydration:
    - `initForUser(userId: string | null)` — set the current user context, hydrate from AsyncStorage when non-null.
    - `hydrateFromLocal()` — load from AsyncStorage (called by `initForUser` or root layout).
    - `hydrateFromRemote(options?: { force?: boolean })` — existing Supabase hydrate semantics, wrapped as a store action.
  - Persistence helpers (internal to the store):
    - `persistState()` — write the current `BudgetState` to AsyncStorage.
    - `persistQueue()` — write the current `BudgetQueue` to AsyncStorage.
  - Domain mutations (mirroring `useBudget`):
    - `setupBudget`, `addIncomeSource`, `updateIncomeSource`, `deleteIncomeSource`
    - `addTransaction`, `updateTransaction`, `deleteTransaction`
    - `addCategory`, `deleteCategory`, `deleteCategories`, `updateCategoryLimit`
    - `updateCycleDay`, `updateCycleAllocation`
    - `applyTemplate`, `resetBudget`, `deleteAllBudgetData`
    - `computeNewCyclePreview`, `createNewCycleFromPreview`, `createNewCycleImmediate`
  - Sync and queue management:
    - `syncNow()`
    - `retryMutation(id: string)`
    - `clearLocal()`
    - `reload()` (if needed as an escape hatch; ideally rarely used once the store is the source of truth).

Implementation details:

- Use Zustand with middleware for:
  - Devtools (optional, dev-only).
  - Selective persistence to AsyncStorage (`persist` or custom).
  - Optional `subscribeWithSelector` to support fine-grained subscriptions.

- Ensure all actions:
  - Update the in-memory state first.
  - Persist to AsyncStorage (debounced if needed).
  - Trigger any required remote-sync actions (queueing + `trySyncMutation`) as part of the same store action.

#### 4.2 AsyncStorage Strategy

- **Hydration**
  - On app startup or when `user.id` becomes available, hydrate the budget store from the existing AsyncStorage keys (as defined in `budgetStorage.ts`).
  - If no stored state is present or data is invalid, fall back to `createEmptyBudgetState(userId)` and persist it.

- **Persistence**
  - Write through: whenever a store action results in a modified `BudgetState` or `BudgetQueue`, write those back to AsyncStorage using the same key scheme already in use.
  - The store becomes the only writer of those keys; screen components no longer call `saveBudgetState`/`saveBudgetQueue` directly.

- **Eventing**
  - `BUDGET_CHANGED_EVENT` and `DeviceEventEmitter` usage for budget becomes obsolete once all consumers switch to Zustand.
  - During migration we may temporarily keep `emitBudgetChanged` wiring but mark it deprecated; final state should remove budget-related eventing entirely.

#### 4.3 What Goes Into Zustand vs Local UI State

Guidelines:

- **Goes into Zustand (global domain state)**
  - Budget domain entities: cycles, categories, income sources, transactions, preferences, and queue.
  - Aggregate and derived values that multiple screens need (e.g. `totals`, active cycle summary, `pendingCount`, sync flags).
  - Cross-screen behavior such as “has user set up a budget?”, “current payday day”, or “current allocation percentages”.

- **Stays in local state (per-screen / per-component)**
  - Modal open/close flags (`showEditIncomeModal`, `showResetConfirm`, etc.).
  - Form input fields (`incomeName`, `incomeAmount`, `applyDeductions`, filters like `filter: 'all' | BudgetBucket`).
  - Temporary UI-only data (e.g. which accordion sections are open, which category is selected for editing, animation state).
  - One-off confirmation payloads that only matter while a screen is focused.

`useBudgetScreenState` should be gradually refactored to:

- Consume global data from `useBudgetStore` selectors.
- Manage only view-specific state locally or via smaller feature hooks (e.g. `useIncomeFormState`, `useCategoryModals`).

### 5. Migration Plan

#### 5.1 Step 1 — Introduce Zustand and Budget Store (Behind the Scenes)

- Add Zustand as a dependency in `cediwise-mobile-app`.
- Implement the `useBudgetStore` module with:
  - Initial state shape.
  - Hydration from AsyncStorage based on existing `budgetStorage` key logic.
  - Read-only selectors for `state`, `queue`, `totals`, `pendingCount`, `isLoading`, `isSyncing`, etc.
  - A minimal set of mutations needed by a non-critical screen (e.g. read-only + basic reload).
- Wire the store to use the current Supabase and AsyncStorage utility functions rather than duplicating logic.

Acceptance criteria:

- Unit tests confirming hydration from AsyncStorage for valid/invalid/missing payloads.
- Store initialization does not change current runtime behavior when not yet used by any screen.

#### 5.2 Step 2 — Root Integration and Hydration

- In `app/_layout.tsx` (or an equivalent root-level component):
  - On auth user load (`useAuth`), call `useBudgetStore.getState().initForUser(user.id)` (or a hook-friendly wrapper) to:
    - Set the active `userId`.
    - Trigger a single hydration from AsyncStorage for that user.
- Ensure the existing one-time Supabase hydrate (`hydrateFromRemote` guarded by `hasHydratedThisSession`) now delegates to the store’s action instead of to `useBudget`.

Acceptance criteria:

- On app startup with an existing budget, the store contains the same state that `useBudget` would have loaded.
- No duplicate AsyncStorage reads beyond what currently happens in `useBudget`.

#### 5.3 Step 3 — Migrate `useBudget` to Delegate to the Store

- Refactor the existing `useBudget(userId)` hook to:
  - Internally subscribe to `useBudgetStore` selectors instead of reading from AsyncStorage itself.
  - Forward all actions to the store’s actions.
  - Ignore its `userId` argument or use it only as a guard that checks consistency with the store’s `userId`.

This creates a compatibility layer so that call sites can keep using `useBudget(userId)` while the implementation is now powered by Zustand.

Acceptance criteria:

- There is one canonical source of budget state inside the store.
- All `useBudget` call sites continue to function with no behavior change, but no longer touch AsyncStorage directly or subscribe to `BUDGET_CHANGED_EVENT`.

#### 5.4 Step 4 — Replace Direct `useBudget` Usages with Store Selectors

Gradually migrate high-impact call sites to use the store directly instead of the compatibility hook. Suggested order:

1. `TriggerContext` — read `incomeSources.length` and `totals` from `useBudgetStore` selectors.
2. `useHomeScreenState` — use `totals`, `state` from the store.
3. Budget-related screens:
   - `useBudgetScreenState`
   - `app/(tabs)/budget`
   - `app/budget-templates`, `app/expenses`, `app/queue`
4. Supporting flows:
   - Any place that uses `hydrateFromRemote`, `syncNow`, or `resetBudget`.

During this phase:

- Keep `useBudget` exported and functional for any call sites not yet converted.
- Prefer selector usage: e.g. `useBudgetStore((s) => s.totals)` instead of pulling the entire store.

Acceptance criteria:

- All migrated components compile and behave identically from a user perspective.
- No new references to `useBudget` are added; new code uses the store directly.

#### 5.5 Step 5 — Remove Event-Based Sync and Legacy Storage Paths

- Once all `useBudget` call sites are either:
  - Deleted, or
  - Thin wrappers over `useBudgetStore`,
  then:
  - Remove `BUDGET_CHANGED_EVENT` and `DeviceEventEmitter` usage from `budgetStorage.ts`.
  - Remove or deprecate functions that are no longer used externally (e.g. legacy `loadBudgetState`/`loadBudgetQueue` if the store now owns them).

Acceptance criteria:

- No references to `BUDGET_CHANGED_EVENT` remain.
- The only code paths that read or write budget-related AsyncStorage keys live inside the store (or a very small set of utility functions consumed solely by the store).

#### 5.6 Step 6 — Optional: Debts & Recurring Expenses

If we proceed with Phase 2:

- Create `useDebtStore` and `useRecurringExpenseStore` with:
  - Single in-memory state per domain.
  - AsyncStorage-backed cache plus Supabase-based source of truth, similar to current `useDebts` and `useRecurringExpenses`, but centralized.
- Wrap current hooks as compatibility layers delegating into these stores.
- Migrate call sites to selectors over time.

Acceptance criteria:

- Debts and recurring expenses follow the same architectural pattern as budget.
- AsyncStorage usage is unified and testable at the store layer.

### 6. Testing & Monitoring

- **Unit tests**
  - Store initialization and hydration behavior with various AsyncStorage payloads.
  - Key actions: `setupBudget`, `addTransaction`, `updateCycleDay`, `resetBudget`, `deleteAllBudgetData`.
  - Persistence: verify that store mutations lead to the expected AsyncStorage writes (mocked).

- **Integration / UI tests**
  - Budget happy path: create income, categories, record transactions, switch cycles, ensure UI matches existing behavior.
  - Edge cases: offline flows (mutations queued, then synced), reset flows, delete-all-budgets flows.

- **Runtime monitoring**
  - In internal builds, log store hydration timings and the frequency of AsyncStorage reads/writes compared to current implementation.
  - Watch for performance regressions, especially on low-end devices, when large budgets are present.

### 7. Risks & Mitigations

- **Risk: Subtle behavior changes during migration**  
  Moving from per-hook local state to a single global store may change the timing of some updates or when loading flags clear.
  - *Mitigation*: keep `useBudget` as a compatibility wrapper until we are confident in parity; ship behind an internal build and compare behavior side by side.

- **Risk: Over-centralizing UI state**  
  There is a temptation to put every bit of screen state into the store.
  - *Mitigation*: enforce the guideline that only domain data and cross-screen aggregates belong in stores; `useBudgetScreenState` and similar hooks should be refactored to lean on the store but maintain local UI concerns.

- **Risk: AsyncStorage usage bugs**  
  Incorrect key usage or partial migrations may lead to stale or corrupted data.
  - *Mitigation*: reuse existing key helpers from `budgetStorage.ts` and add targeted tests around hydration and migration of previously stored payloads.

### 8. Acceptance Criteria (Phase 1 Complete)

Phase 1 (budget store) is considered complete when:

- A Zustand-based `useBudgetStore` exists and is the single source of truth for budget state and queue.
- All budget-related AsyncStorage reads/writes are driven by the store (or its dedicated utilities), not by screens or ad-hoc hooks.
- `useBudget` has been converted into a thin compatibility wrapper that delegates to the store, or its usage has been completely removed from the codebase.
- `BUDGET_CHANGED_EVENT` and related `DeviceEventEmitter` plumbing for budget have been removed.
- Core budget flows (setup, viewing, editing, transactions, syncing, resetting) behave identically for end users compared to the pre-Zustand implementation.
