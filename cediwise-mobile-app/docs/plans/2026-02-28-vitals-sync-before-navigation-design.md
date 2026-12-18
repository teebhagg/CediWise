# Vitals Profile Sync Before Navigation — Design

**Date:** 2026-02-28  
**Status:** Approved  
**Iteration:** Initial release (online-first). Offline support deferred.

---

## Overview

When the user completes the vitals wizard (last screen, Finish), block navigation until the profile is successfully persisted to the database **when online**. When offline, allow navigation immediately with local-only data. This prevents conflicts where home and budget screens flip `setupCompleted` because remote still has `setup_completed: false` after a failed sync.

---

## Problem

**Current behavior:** `handleFinish` enqueues the profile mutation, calls `trySyncMutation` once, then writes local caches and navigates regardless of sync success. If sync fails (transient error, timeout), the user lands on budget/home with local `setupCompleted: true`, but remote has `setup_completed: false`. When `useProfileVitals` or `usePersonalizationStatus` refreshes and fetches remote, they overwrite local with remote → `setupCompleted` flips to false → UI shows "setup incomplete" despite vitals being done locally.

**Impact:** Home may show "complete setup", budget may show ApplyVitalsCard, confusing and broken UX.

---

## Solution: Option A (Block When Online)

| Scenario               | Action                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| **Online + sync OK**   | Block Finish, sync profile to DB, write caches, setup budget locally, navigate                           |
| **Online + sync fail** | Show error + Retry. User stays on vitals until success. No "Continue anyway" escape for initial release. |
| **Offline**            | Do not block. Write caches, setup budget locally, navigate immediately.                                  |

**Block on:** Profile `upsert_profile` only. Budget mutations (cycles, categories, income) remain queued; budget screen already runs `syncNow` on load.

---

## Data Flow

```
Finish pressed
    │
    ▼
isOnline()?
    │
    ├── No  ──► write caches + budget setup locally ──► navigate
    │
    └── Yes ──► enqueue profile mutation
                    │
                    ▼
               trySyncProfileWithRetries (2–3 attempts, ~1–2s backoff)
                    │
                    ├── Success ──► write caches + budget setup ──► navigate
                    │
                    └── Fail ──► setError("..."), show Retry, stay on vitals
```

---

## Implementation Details

### 1. Connectivity Check

- Use existing `isOnline()` from `utils/connectivity.ts` (HEAD request to Supabase).
- No NetInfo required for this iteration.

### 2. Sync with Retries

- **Attempts:** 2–3.
- **Backoff:** ~1s between attempts.
- **Scope:** Profile mutation only (`upsert_profile`).
- **Flow:** Enqueue → `trySyncMutation` in loop until success or max attempts.

### 3. Loading & Error UX

- **Loading:** Primary button shows loading state; label "Saving…" or "Finishing…".
- **Error:** Message below step content: e.g. "Couldn't save. Check your connection and try again."
- **Retry:** User taps Finish again to retry (button re-enabled when error is set).
- No "Continue anyway" for initial release.

### 4. Offline Path

- If `!await isOnline()`: skip sync, proceed with existing flow (write caches, budget setup, navigate).
- Same behavior as current "offline" case; no changes to local persistence.

### 5. Files to Modify

| File                   | Changes                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `app/vitals/index.tsx` | `handleFinish`: branch on `isOnline()`, add retry loop for online path, adjust error/loading UX |
| None else              | Profile/budget sync logic, caches, `trySyncMutation` unchanged                                  |

---

## Error Handling

- **Sync fail after retries:** Show error, keep user on vitals. Button re-enabled for manual retry.
- **User backgrounds app / loses connection:** Next Finish attempt may hit offline path → navigate.
- **Transient failure:** Retries handle most cases.

---

## Success Criteria

1. Online: profile is in DB before navigation to budget.
2. Online + sync fail: user sees clear error and can retry; no navigation.
3. Offline: user navigates immediately with local data; no blocking.
4. Home and budget never flip `setupCompleted` due to stale remote after vitals completion.

---

## Out of Scope (Next Iteration)

- Pending-sync indicator on home/budget.
- Background sync when back online.
- "Continue anyway" / "Save and continue offline" when online sync fails.
- NetInfo for real-time connectivity (optional improvement).

---

## Implementation Plan

1. **Extract sync-with-retry helper** in `handleFinish` or `utils/budgetSync.ts`:

   - `trySyncProfileWithRetries(userId, mutation, maxAttempts = 3, backoffMs = 1000)`.

2. **Refactor `handleFinish`** in `app/vitals/index.tsx`:

   - Validate, compute payload, enqueue mutation (unchanged).
   - Branch: `if (!(await isOnline()))` → offline path (current behavior).
   - Else: call retry helper; on success → write caches, budget setup, navigate; on fail → setError, setLoading(false).

3. **Update loading label** on Finish button to "Saving…" when `loading` is true.

4. **Update error message** for sync failure: "Couldn't save. Check your connection and try again."

5. **Manual test:** Online, offline, flaky network (throttle), retry flow.
