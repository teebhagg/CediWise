# Skia Glassmorphism Design

**Date:** 2026-05-05  
**Status:** Approved  
**Project:** CediWise Mobile App (Expo SDK 54)

## Overview

Add `@shopify/react-native-skia` to enable glassmorphism effects on Android, replacing the current solid-color fallback in `GlassView.tsx`. Skia also serves as a dependency base for future community components.

**Current Problem:** `GlassView.tsx` uses `expo-blur` on iOS but falls back to solid colors on Android.

**Technical Approach:** Skia Canvas renders a semi-transparent `<Rect>` with `ImageFilter.MakeBlur()` applied. This creates a blurred frosted overlay effect. Note: This is NOT true background blur (like iOS UIVisualEffectView) — it's a blurred semi-transparent overlay that approximates the glassmorphism look.

## Architecture

```
@shopify/react-native-skia (foundation layer)
├── SkiaGlassView (new component)
│   ├── iOS: Skia blur overlay (optional - expo-blur still available)
│   └── Android: Skia blur overlay (replaces solid color)
├── components/skia/ (future community components)
└── Reanimated (unchanged - handles layout/transform animations)
```

- Skia installed as peer dependency via `npx expo install @shopify/react-native-skia`
- Skia config plugin explicitly added to `app.json`
- Skia handles visual effects (blurred overlay) via Canvas API
- Reanimated continues to handle layout/transform animations (opacity, position)

## SkiaGlassView Component

**Location:** `cediwise-mobile-app/components/skia/SkiaGlassView.tsx`

**Props (matches current GlassView interface):**

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `intensity` | `number` | `50` | Blur value (1-100), clamped to valid range |
| `tint` | `string` | `"dark"` | Color tint: `"dark"` (deep green), `"light"` (white), `"default"` |
| `style` | `ViewStyle` | `undefined` | Standard ViewStyle prop |
| `children` | `ReactNode` | `undefined` | Child components |

**Implementation Details:**

- Uses Skia `<Canvas>` with absolute positioning to fill parent container
- Renders a `<Rect>` with width/height set to canvas bounds
- Applies `<Paint>` with:
  - `color` set to semi-transparent tint color (opacity 0.65)
  - `imageFilter={ImageFilter.MakeBlur(blurRadius, blurRadius, TileMode.Clamp)}`
- Blur radius calculation: `blurRadius = clamp(intensity, 1, 100) / 100 * 20`
- Children wrapped in a separate `<View>` with `zIndex: 1` positioned on top of Canvas
- Parent container must have explicit dimensions (or `flex: 1`) for Canvas to size correctly

**Color Palette (matches CediWise banker aesthetic):**
- `dark`: `rgba(27, 67, 50, 0.65)` — deep green with transparency
- `light`: `rgba(255, 255, 255, 0.65)` — white with transparency
- `default`: `rgba(31, 41, 55, 0.65)` — gray with transparency

**Input Validation:**
- `intensity` clamped to [1, 100] range using `Math.min(Math.max(val, 1), 100)`
- Invalid values logged as warnings (not errors)
- Default values used for missing/invalid props

## Expo Configuration

Add to `app.json` (or `app.config.js`):

```json
{
  "expo": {
    "plugins": ["@shopify/react-native-skia"]
  }
}
```

**Installation:**
```bash
cd cediwise-mobile-app
npx expo install @shopify/react-native-skia
```

The config plugin registers native modules required for Skia to work on iOS and Android.

**Version:** Use latest compatible version (^2.4.14 or higher for RN 0.81.5)

## Error Handling & Fallbacks

**Skia Unavailability Detection:**
```tsx
let SkiaAvailable = true;
try {
  require("@shopify/react-native-skia");
} catch (e) {
  SkiaAvailable = false;
}
```

**Fallback Behavior:**
- If Skia fails to load (native module unavailable), component renders a standard `<View>` with solid background matching the tint color
- Glass effect is visual only — no impact on app stability
- No crash risk — graceful degradation with console warning

## Integration with Existing Code

- `GlassView.tsx` stays as-is for backward compatibility
- `SkiaGlassView` is the recommended replacement for Android
- iOS can use either `GlassView` (expo-blur) or `SkiaGlassView` (Skia) for consistency
- Components currently using `GlassView` can migrate one at a time
- No changes to Reanimated animations — they animate the container, not the blur

**Files that may migrate to SkiaGlassView:**
- `components/GlassView.tsx` (reference implementation)
- `components/CediCalendarPickerModal.tsx` (uses BlurView)
- Tab bar, headers, cards, modals (future glassmorphism expansion)

## Testing

**Manual Testing:**
- Verify blur renders correctly on Android (primary goal)
- Verify blur renders on iOS (parity check with expo-blur)
- FPS check during scroll in list views to confirm no performance regression
- Visual comparison: iOS expo-blur vs Skia blur overlay

**Automated Testing (future enhancement):**
- Snapshot tests for component rendering
- Unit tests for prop validation and clamping
- Fallback behavior tests (mock Skia unavailability)

## Future Scope

With Skia as a foundation layer, the following become possible:
- Community Skia components (charts, shaders, effects)
- Custom shader effects (noise textures, gradient overlays)
- Animated blur transitions (pulsing, intensity changes)
- Advanced graphics (paths, shapes, custom paint effects)

## Decisions Log

| Decision | Rationale |
|----------|-----------|
| Skia overlay approach (not true background blur) | True background blur requires content capture which is complex; overlay approximation is simpler and performant for the glassmorphism aesthetic |
| iOS can use either expo-blur or Skia | expo-blur works fine on iOS; Skia gives cross-platform consistency if desired |
| Input validation added | Prevents Skia rendering errors from invalid blur values |
| Config plugin explicitly documented | Required for native module registration in Expo; not automatic despite docs suggestion |
| Skia + Reanimated together | Reanimated excels at layout animations; Skia at visual effects — complementary, not competing |
| App-wide glassmorphism goal | User wants consistent frosted glass look across all surfaces |
| Skia as dependency base | User plans to integrate community Skia components later |
