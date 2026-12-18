---
name: In-app Google login
overview: Replace the current browser-based Google sign-in (Supabase OAuth + WebBrowser) with native in-app Google Sign-In on iOS and Android using the existing @react-native-google-signin/google-signin SDK and Supabase's signInWithIdToken, so users see the system account picker and consent inside the app. Keep the existing OAuth flow for web.
todos: []
isProject: false
---

# In-app Google login

## Current state

- **Google sign-in** is implemented in [cediwise-mobile-app/utils/auth.ts](cediwise-mobile-app/utils/auth.ts) via **Supabase OAuth** + `WebBrowser.openAuthSessionAsync`: the app opens a browser (or in-app browser tab), user signs in there, and returns to the app via redirect. This is not the in-app native account picker you want.
- **Dependencies**: [cediwise-mobile-app/package.json](cediwise-mobile-app/package.json) already includes `@react-native-google-signin/google-signin` and `@react-native-firebase/auth`; the Google Sign-In native SDK is **not used** anywhere.
- **Backend**: Supabase supports **native sign-in** with [signInWithIdToken](https://supabase.com/docs/reference/javascript/auth-signinwithidtoken): you pass a Google ID token and get a Supabase session. No custom Edge Function is required.
- **Config**: [cediwise-mobile-app/google-services.json](cediwise-mobile-app/google-services.json) has a **Web client** (client_type 3): `758685762731-vh9reoikjerbsu8pbcigndi29tdb7fp9.apps.googleusercontent.com`. This is the `webClientId` needed for server-side verification and for the native SDK to return an ID token.

## Target behavior (from your references)

- **In-app**: Account picker and “Sign in to [App]” / “Continue as [Name]” consent are shown **inside the app** (native UI from Google Play services / Google Sign-In SDK), not in an external browser.
- **Android**: One Tap or standard sign-in shows the system account picker modal.
- **iOS**: Native Google Sign-In UI in-app.
- **Web**: Keep current OAuth + redirect flow (no native SDK on web).

## Architecture

```mermaid
sequenceDiagram
  participant User
  participant App
  participant GoogleSDK as Google Sign-In (native)
  participant Supabase

  User->>App: Tap "Continue with Google"
  App->>GoogleSDK: signIn() / getTokens()
  GoogleSDK->>User: In-app account picker + consent
  User->>GoogleSDK: Choose account, Continue
  GoogleSDK->>App: idToken (+ user info)
  App->>Supabase: signInWithIdToken(provider: 'google', token: idToken)
  Supabase->>App: session
  App->>App: storeAuthData(), navigate to app
```

## Implementation plan

### 1. Configure Google Sign-In at app startup (native only)

- Add a small **auth/native-google** (or similar) module or init in [cediwise-mobile-app/app/layout.tsx](cediwise-mobile-app/app/_layout.tsx) that runs once when the app loads.
- Call `GoogleSignin.configure({ webClientId: '<web_client_id>' })` with the Web client ID from `google-services.json` (`758685762731-vh9reoikjerbsu8pbcigndi29tdb7fp9.apps.googleusercontent.com`). Use a constant or env variable so it’s not hardcoded in multiple places.
- Run this only when `Platform.OS === 'ios' || Platform.OS === 'android'` (not on web). Guard with a try/catch so Expo Go or missing native module don’t crash the app.

### 2. Implement native path in `signInWithGoogle()` in [cediwise-mobile-app/utils/auth.ts](cediwise-mobile-app/utils/auth.ts)

- **Branch by platform**:
  - **Web**: Keep the existing implementation (Supabase `signInWithOAuth` + `WebBrowser.openAuthSessionAsync` + parsing redirect URL and `storeAuthData`). No change.
  - **iOS / Android**:
    - Call `GoogleSignin.signIn()` (or the API that shows the account picker; see library docs for optional `signInSilently` vs full `signIn`).
    - On success, get the ID token: use the sign-in result or `GoogleSignin.getTokens()` (ensure `webClientId` is set so ID token is present).
    - Call `supabase.auth.signInWithIdToken({ provider: 'google', token: idToken })`.
    - On success, get session and user from the response, then `extractUserData(session.user)`, build `StoredAuthData`, and call `storeAuthData(authData)` (same shape as the rest of the file). Return `{ success: true }`.
    - On cancel or error (e.g. no idToken, network, or Supabase error), return `{ success: false, error: '<user-friendly message>' }`.
- Ensure **single responsibility**: keep token exchange and storage in `auth.ts`; the auth screen only calls `signInWithGoogle()` and handles success/error/navigation as it does today.

### 3. iOS-specific setup

- **Google Sign-In for iOS** typically requires an iOS OAuth client in Google Cloud Console and a URL scheme in the app. If not already done:
  - Create an **iOS OAuth client** in the same Google project and add the bundle ID (e.g. `com.cediwise.app` from [cediwise-mobile-app/app.json](cediwise-mobile-app/app.json)).
  - Add the **reversed client ID** as a URL scheme in `app.json` (Expo) or `Info.plist` so the SDK can handle the redirect. Check `@react-native-google-signin/google-signin` iOS setup docs for the exact key and value.
- If the project uses Expo config plugins for Google Sign-In, add or update the plugin so the native project gets the URL scheme and dependencies.

### 4. Auth screen and UX

- **No change required** to the auth screen for the basic in-app flow: the existing “Continue with Google” button in [cediwise-mobile-app/app/auth/index.tsx](cediwise-mobile-app/app/auth/index.tsx) can keep calling `signInWithGoogle()`. On native, the system account picker and consent will appear as an overlay when the user taps the button.
- **Design / accessibility** (per your attached skills): keep the button’s touch target at least 44–48px, preserve loading state during `signInWithGoogle()`, and show clear error feedback (e.g. via existing `useAppToast`). No need to build a custom account list; the native SDK provides the “Choose an account” / “Continue as [Name]” UI.

### 5. Callback and deep links

- **Native path**: Does not use the OAuth redirect; the promise from `signInWithGoogle()` resolves in-app. No change to how navigation runs after success (e.g. `router.replace('/(tabs)')` or post-auth route).
- **Web and Android fallback**: Keep [cediwise-mobile-app/app/auth/callback.tsx](cediwise-mobile-app/app/auth/callback.tsx) for web OAuth redirects and for any Android deep link that might still open with tokens (current behavior). No change to callback logic.

### 6. Error handling and edge cases

- User cancels account picker or consent: map to a clear “Sign-in cancelled” (or similar) and do not treat as a generic failure.
- No ID token (e.g. misconfiguration): show a clear error; log for debugging.
- `signInWithIdToken` fails (e.g. provider not enabled in Supabase, invalid token): surface Supabase error message in a user-friendly way and log details.
- **Expo Go**: Native Google Sign-In may not be available in Expo Go. Reuse the same pattern as Firebase phone auth: if the native module is missing or configure fails, either show a message that Google sign-in requires a dev build or fall back to the browser OAuth flow on native if you want (optional; can be a follow-up).

## Files to touch (summary)

| File                                                                         | Change                                                                                                                                  |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [cediwise-mobile-app/utils/auth.ts](cediwise-mobile-app/utils/auth.ts)       | Add native branch in `signInWithGoogle()`: Google Sign-In SDK → idToken → `signInWithIdToken` → `storeAuthData`. Keep web branch as-is. |
| [cediwise-mobile-app/app/layout.tsx](cediwise-mobile-app/app/_layout.tsx)    | One-time `GoogleSignin.configure({ webClientId })` on native (ios/android), guarded by platform and try/catch.                          |
| [cediwise-mobile-app/app.json](cediwise-mobile-app/app.json) (or app config) | Add iOS URL scheme for Google Sign-In if required; add/update config plugin if used.                                                    |
| Env / constants                                                              | Add Web client ID as constant or env variable and use it in configure and (if ever needed) elsewhere.                                   |

## Testing

- **Android**: Dev build, tap “Continue with Google” → in-app account picker and consent → success and redirect into app.
- **iOS**: Same, after iOS client and URL scheme are set.
- **Web**: Unchanged; OAuth in browser then redirect back and callback handler.
- **Cancel**: Dismiss account picker or “Continue” screen → app shows cancellation message and stays on auth screen.

## Optional (out of scope for minimal plan)

- **Custom modal** before triggering sign-in (e.g. “Sign in to CediWise” with Privacy/Terms links): can be added later; the reference “in-app” experience is satisfied by the native SDK UI.
- **Sign-out** from Google: if you need to revoke app access, call `GoogleSignin.revokeAccess()` / `signOut()` on app sign-out; current plan focuses on sign-in only.
