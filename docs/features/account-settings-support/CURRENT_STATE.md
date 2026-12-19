# Feature CW-MOB-16 — Account settings, support, updates, and sync queue

**Last reviewed:** 2026-11-27 02:50 UTC  
**Status:** Profile, local sync queue, feedback, legal, update-check, notification controls, logout, and account deletion surfaces exist in source. External behavior is not certified. The iOS startup policy gate now waits for the bounded policy read unless a confirmed cached mandatory decision can block immediately.

## 1. Purpose and problem solved

**Verified:** Lets users manage identity/display name, understand app/legal information, request support, control notifications, inspect/retry local writes, update the app, log out, and request account deletion.

## 2. Target user and expected outcome

Returning users need a clear place to manage their account and recover from sync or update issues; users also need an identifiable route to support and data deletion.

## 3. Current capabilities and journey

Profile links to edit name/provider, SMS import settings, notification toggle, feedback, privacy/terms, local queue, logout, and two-stage delete confirmation. Queue screen lists pending mutations and offers item retry, retry all, refresh, and a testing-only local budget reset. Update checks read app-version policy and can invoke native update/store flows.

## 4. Screens, components, hooks, state, services, and persistence

- Screens: `app/(tabs)/(home,budget,learn,business)/profile/index.tsx`, `app/(tabs)/(home,budget,learn,business)/profile/edit.tsx`, `app/(tabs)/(home,budget,learn,business)/feedback.tsx`, `app/privacy.tsx`, `app/terms.tsx`, `app/(tabs)/(home,budget,learn,business)/queue/index.tsx`.
- Logic: `hooks/useUpdateCheck.ts`, `services/inAppUpdates.ts`, `services/versionUpdatePolicy.ts`, `services/notifications.ts`, `utils/budgetStorage.ts`, `utils/budgetSync.ts`, `utils/auth.ts`.
- Data: profile/auth metadata, feedback, app-version policy, notification device state, and the local budget/SME mutation queues.

## 5. Rules, validation, calculations, and edge cases

**Verified:** Display contact prefers a phone number for synthetic phone-auth addresses; profile name save is trimmed; delete requires two confirmation steps; logout performs device and store cleanup; queue retry actions report failures. The local reset UI explicitly says remote Supabase records are not deleted. **Needs Validation:** exact account-deletion coverage and local data cleanup after deletion.

## 6. Loading, empty, success, error, and offline states

Profile/edit expose loading and save errors; queue has empty, pending, syncing, retry, and error states. Offline sync leaves queued work locally. Update startup uses a cached mandatory decision or waits up to the bounded remote policy read before exposing navigation; no confirmed policy after timeout allows normal use. Store-update behavior depends on platform and release channel. **Needs Validation:** queue recovery, retry backoff clarity, and interrupted deletion while offline.

## 7. Dependencies and integrations

Supabase Auth/database/Edge Functions, SecureStore/AsyncStorage, Expo Notifications, Expo in-app update package, App Store/Play Store links, Sentry/PostHog/Firebase analytics, and the external feedback service.

## 8. Limitations and confusing flows

The queue surface exposes internal mutation concepts and includes a testing-only local reset action. Users may not know which records are saved locally versus remotely. Legal routes are static copies; source presence does not establish legal review. Update-policy checks are not store rollout evidence.

## 9. Confirmed defects and unverified failure modes

- **Resolved in source:** Startup previously exposed normal navigation before beginning the remote update-policy check. The provider now remains in its bounded loading state until that check settles, while an existing confirmed mandatory decision blocks immediately.
- **Needs Validation:** Server-side deletion may partially complete before local logout, and queued data behavior after deletion is not established by a device/remote test. Store behavior and the full update-policy matrix are not verified.

## 10. Performance, accessibility, security, and testability

Personal data and queues use AsyncStorage in several domains; no app-level encryption is visible for these caches. Some settings controls have labels, but modal focus and assistive-technology flows require testing. Update-policy startup readiness has 3 focused unit cases; the policy suite and full mobile Jest pass (100 suites / 1,067 tests), with TypeScript and focused ESLint passing. The current iPhone 17 Pro simulator source rendered a Docker-local mandatory gate and then cleared it after policy restoration; the local row is confirmed restored to `0.3.2`/optional. See [mandatory gate render](../../audits/evidence/2026-11-27-ios-update-gate-final-source.png) and [cleared gate render](../../audits/evidence/2026-11-27-ios-update-gate-final-source-cleared.png). This is static simulator evidence; policy-button interaction, offline/malformed policy, store failures, and an older native binary remain unverified. Deletion, notification preference, and queue journeys still need integration coverage.

## 11. Missing capabilities and requirements to confirm

Confirm data export, deletion completion/retry contract, support response expectation, queue actions exposed to ordinary users, and whether a user should be able to see last-successful remote sync per domain.

## 12. Proposed improvements

- **Quick wins:** Distinguish device-saved, queued, and server-saved states; move/guard testing-only controls by build type.
- **Medium effort:** Add account deletion, settings, and queue recovery integration scenarios.
- **Substantial:** Define a user-facing data rights flow covering export, deletion, retention, and multi-device completion status.

## Source map

`cediwise-mobile-app/app/(tabs)/(home,budget,learn,business)/profile/`; `app/(tabs)/(home,budget,learn,business)/queue/`; `app/(tabs)/(home,budget,learn,business)/feedback.tsx`; `app/privacy.tsx`; `app/terms.tsx`; `utils/auth.ts`; `utils/resetStoresOnLogout.ts`; `hooks/useUpdateCheck.ts`; `services/notifications.ts`.
