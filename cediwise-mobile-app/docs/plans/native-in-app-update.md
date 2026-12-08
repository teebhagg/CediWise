---
name: Native In-App Updates
overview: Implement native Google Play in-app updates using sp-react-native-in-app-updates, fully replacing the GitHub APK update flow with Play Store native in-app updates for Android.
todos: []
isProject: false
---

# Native In-App Updates for Google Play (sp-react-native-in-app-updates)

## Current State

- **Update flow**: Custom `useUpdateCheck` fetches GitHub releases API, compares versions, and shows `UpdateDialog` with a "Download" button that opens the APK URL
- **Architecture**: `UpdateCheckProvider` in [app/(tabs)/layout.tsx](<cediwise-mobile-app/app/(tabs)/_layout.tsx>), `useUpdateCheck` in [hooks/useUpdateCheck.ts](cediwise-mobile-app/hooks/useUpdateCheck.ts)
- **Stack**: Expo 54, expo-dev-client, `expo-constants` already installed, `babel.config.js` has no module-resolver

## Implementation Strategy

Use `sp-react-native-in-app-updates` for Android Play Store distribution. The library shows Google's **native in-app update UI** (no custom `UpdateDialog` needed). Fully replace the GitHub-based flow; remove `UpdateDialog` and all GitHub API logic.

```mermaid
flowchart TD
    subgraph New [New Flow - Android]
        A2[useUpdateCheck] --> B2{Platform}
        B2 -->|Android| C2[SpInAppUpdates.checkNeedsUpdate]
        C2 --> D2{shouldUpdate?}
        D2 -->|Yes| E2[startUpdate - Native Play UI]
        D2 -->|No| F2[Done]
    end
```

---

## Step 1: Install Dependencies

```bash
npm install sp-react-native-in-app-updates --save
npm install babel-plugin-module-resolver --save-dev
```

- `babel-plugin-module-resolver` is required for the Expo `react-native-device-info` shim (the library depends on device-info; Expo projects use a shim instead).

---

## Step 2: Expo Configuration (react-native-device-info shim)

**2a. Create [cediwise-mobile-app/react-native-device-info.js](cediwise-mobile-app/react-native-device-info.js)**

```javascript
import Constants from "expo-constants";
import { Platform } from "react-native";

export const getBundleId = () => {
  return Platform.OS === "android"
    ? Constants.expoConfig?.android?.package ?? ""
    : Constants.expoConfig?.ios?.bundleIdentifier ?? "";
};

export const getVersion = () => {
  return Constants.expoConfig?.version ?? "0.0.0";
};

export default { getBundleId, getVersion };
```

**2b. Update [cediwise-mobile-app/babel.config.js](cediwise-mobile-app/babel.config.js)**

Add `module-resolver` with alias so the library resolves `react-native-device-info` to the shim:

```javascript
plugins: [
  [
    "module-resolver",
    {
      root: ["."],
      alias: {
        "react-native-device-info": "./react-native-device-info.js",
      },
    },
  ],
  "react-native-reanimated/plugin",
],
```

---

## Step 3: In-App Update Service

**Create [cediwise-mobile-app/services/inAppUpdates.ts](cediwise-mobile-app/services/inAppUpdates.ts)**

- Instantiate `SpInAppUpdates(false)` (debug off for production)
- Export async `checkAndPromptUpdate(options?: { curVersion?: string })`:
  - Call `checkNeedsUpdate({ curVersion })` (curVersion from `Constants.expoConfig?.version` if omitted)
  - If `result.shouldUpdate` and `Platform.OS === "android"`, call `startUpdate({ updateType: IAUUpdateKind.FLEXIBLE })`
  - Use `IAUUpdateKind.FLEXIBLE` (background download, user can dismiss) or `IMMEDIATE` (blocking) per product choice
- Wrap in try/catch, log errors via existing `log` util; do not throw to avoid breaking app
- Use `__DEV__` to pass `true` to constructor when developing

---

## Step 4: Refactor useUpdateCheck

**Update [cediwise-mobile-app/hooks/useUpdateCheck.ts](cediwise-mobile-app/hooks/useUpdateCheck.ts)**

- **Android**: Call `inAppUpdates.checkAndPromptUpdate()`. The native Play UI handles the rest. Remove all GitHub API logic.
- **iOS**: No-op for now ("Google Play first").
- **Timing**: Keep `InteractionManager.runAfterInteractions` to defer the check and avoid blocking first paint (React Native best practice).
- **App state**: Keep the existing `AppState.addEventListener("change", …)` so the check runs again when the app returns to foreground.

---

## Step 5: Update Provider and UI

**Update [cediwise-mobile-app/contexts/UpdateCheckContext.tsx](cediwise-mobile-app/contexts/UpdateCheckContext.tsx)**

- Simplify context: expose only `check` (manual refresh). Remove `updateInfo` and `dismiss` since the native flow handles UI.

**Update [cediwise-mobile-app/app/(tabs)/_layout.tsx](cediwise-mobile-app/app/(tabs)**/\_layout.tsx)

- Remove `UpdateDialog` rendering and related state entirely. The native Play flow replaces it.

**Cleanup**

- Delete [cediwise-mobile-app/components/UpdateDialog.tsx](cediwise-mobile-app/components/UpdateDialog.tsx) (no longer used).

---

## Step 6: Prebuild and Build

Because `sp-react-native-in-app-updates` includes native code:

1. Run prebuild (if using custom native changes):

```bash
 npx expo prebuild --clean
```

1. Create a new EAS build:

```bash
 eas build --platform android --profile production
```

Or use your existing production/preview profile.

---

## Important Constraints (from library and Google)

| Constraint              | Detail                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Debug builds            | In-app updates do **not** work on debug builds. Use release builds (e.g. internal testing or production).                                                           |
| Play Store distribution | App must be installed from Play Store (or Internal App Sharing) for updates to be detected.                                                                         |
| Version code            | Store version must have a higher `versionCode` than the installed app.                                                                                              |
| Testing                 | Use [Internal App Sharing](https://support.google.com/googleplay/android-developer/answer/9303479) with two builds (e.g. v100 installed, v101 on Play) to validate. |

---

## FLEXIBLE vs IMMEDIATE

- **FLEXIBLE** (recommended default): User can keep using the app while the update downloads; install is prompted when ready.
- **IMMEDIATE**: Full-screen blocking UI until the user updates.

Plan assumes **FLEXIBLE** unless you specify otherwise.

---

## Testing Checklist

1. Build a release AAB/APK with version `0.1.7` (or lower), upload to Internal App Sharing.
2. Build a release with version `0.1.8` (or higher), upload to Internal App Sharing.
3. Install the older version on a device from the Play/Internal App Sharing link.
4. Open the newer version’s link but do **not** install (to make Play think an update exists).
5. Open the app; the native in-app update prompt should appear.
