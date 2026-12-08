# Feature icon blob — liquid animation redesign

**Date:** 2026-06-14  
**Status:** Implemented  
**Scope:** `cediwise-web-official` homepage feature icons (`FeatureSwitcher` / `FeatureIconBlob`)

## Problem

The current blob animation feels wobbly rather than liquid because:

1. Each icon uses a **different duration** (`6.2 + seed × 0.45` and `8.5 + seed × 0.55`).
2. The **ring and core** run on separate keyframes, durations, and delays.
3. **`ease-in-out`** slows at every keyframe stop, creating visible pauses.
4. Only **4 keyframe stops** on the core produce chunky shape jumps.

## Goals

| Goal | Target |
|------|--------|
| Speed | **1.7× faster** than current baseline (~7s core → ~4.12s) |
| Feel | Continuous, liquid morph — no ease pauses |
| Pattern | **One shared motion** for all five icons |
| Stagger | **Fixed offset** per icon index (option B) |
| A11y | Preserve `prefers-reduced-motion: reduce` static fallback |

## Approaches considered

### A — Refined CSS keyframes (recommended)

Single keyframe path, 8 evenly spaced stops, `linear` timing, ring locked to core phase with subtle scale only. Stagger via `--blob-index`.

**Pros:** Minimal diff, no new deps, GPU-friendly (`border-radius` + `transform`).  
**Cons:** True “goo” merge effects not possible without SVG filters.

### B — SVG `feTurbulence` + displacement

Liquid distortion via filter pipeline.

**Pros:** Visually wetter.  
**Cons:** Heavier, blurrier at 64px, harder to tune, overkill for icon badges.

### C — Framer Motion `animate` on borderRadius

Drive morph from React with spring physics.

**Pros:** Fine-grained control.  
**Cons:** Five running JS animations on scroll; duplicates CSS already in place; worse for reduced-motion.

**Decision:** **Approach A.**

## Design

### Timing

```text
BLOB_DURATION_S = 7 / 1.7 ≈ 4.12
BLOB_STAGGER_S  = 0.15   // per feature index (0–4)
```

- Remove all `seed`-based duration and delay math.
- Pass `index={feature.id - 1}` into `FeatureIconBlob`.
- Set `--blob-duration: 4.12s` (constant).
- Set `--blob-delay: calc(var(--blob-index) * 0.15s)` on both ring and core.

Ring uses the **same duration and delay** as the core (phase-locked).

### Easing

Replace `ease-in-out` with **`linear`** on both layers so morph velocity stays even through the loop.

Optional micro-softening (if linear feels too mechanical in QA):  
`cubic-bezier(0.37, 0, 0.63, 1)` — still continuous, less pause than ease-in-out.

Default implementation: **`linear`**.

### Keyframes — shared liquid loop

One `@keyframes feature-icon-blob` used by **both** `.feature-icon-blob` and `.feature-icon-blob-ring`:

- **8 stops** at 0%, 12.5%, 25%, … 100% (12.5% steps).
- Each stop shifts border-radius percentages by **small increments** (~6–10%) so adjacent frames interpolate smoothly.
- Path is **closed** (0% = 100%) for seamless loop.
- Values stay in a tight band (roughly 30–70% per axis) to avoid extreme spikes.

Ring-only addition at the **same keyframe percentages**:

```css
transform: scale(var(--ring-scale, 1));
```

With `--ring-scale` stepped subtly: `1 → 1.05 → 1.02 → 0.98 → 1` across the loop (no rotation — rotation desyncs the liquid read).

Core blob: no transform (icon stays stable).

### Component changes (`FeatureIconBlob`)

| Before | After |
|--------|--------|
| `seed: number` | `index: number` (0-based) |
| `duration = 6.2 + seed * 0.45` | `BLOB_DURATION_S` constant |
| `ringDuration = 8.5 + seed * 0.55` | same as core |
| `--blob-delay: -seed * 1.1s` | `--blob-index` + stagger formula |
| Separate ring delay | Same delay as core |

Call site: `index={feature.id - 1}`.

### Files touched

1. `cediwise-web-official/src/styles.css` — keyframes, timing, ring transform keyframes or shared animation
2. `cediwise-web-official/src/components/landing/FeatureSwitcher.tsx` — `FeatureIconBlob` props and CSS variables

No new files. No changes to `FeatureInsightLayout` or other pages unless blobs are reused later.

### Reduced motion

Existing block unchanged:

```css
@media (prefers-reduced-motion: reduce) {
  .feature-icon-blob,
  .feature-icon-blob-ring {
    animation: none;
    border-radius: 1rem;
    transform: none;
  }
}
```

### Success criteria

- [ ] All five icons complete one morph cycle in ~4.1s (1.7× faster than ~7s baseline).
- [ ] Motion looks continuous — no obvious slow-downs at corners of the loop.
- [ ] Icons read as the **same animation** with a visible wave stagger (~0.15s steps).
- [ ] Ring and core stay in phase (no independent wobble).
- [ ] Build passes; no layout shift on icons.

### Out of scope

- SVG goo filters
- Blob on feature detail pages
- HyperFrames / video export

## Test plan

1. Run `npm run build` in `cediwise-web-official`.
2. Visual check on homepage features section (desktop + mobile).
3. Toggle OS “Reduce motion” — icons should be static rounded squares.
4. Compare before/after: stagger should read as a gentle wave when multiple items are on screen.
