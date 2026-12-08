/** Shared visual tokens for mobile controls and scroll-linked motion. */
export const DESIGN_TOKENS = {
  typography: {
    buttonLabel: {
      fontFamily: "Figtree-Regular",
      fontWeight: "400" as const,
    },
    expandedHeader: {
      titleSize: 30,
      titleLineHeight: 36,
      compactTitleSize: 17,
      subtitleSize: 15,
      subtitleLineHeight: 20,
      subtitleGap: 6,
      titleBottomInset: 8,
    },
  },
  colors: {
    /** The only tint a header button may carry. */
    headerAccent: "#10B981",
    /** Text and icons on a green header button. */
    onHeaderAccent: "#000000",
  },
  controls: {
    buttonHeight: 48,
    minimumTouchTarget: 44,
    headerButtonSize: 44,
  },
  layout: {
    expandedHeaderHeight: 164,
    iosNativeStandardHeaderHeight: 44,
  },
  motion: {
    expandedHeader: {
      // Front-load title scaling while keeping the endpoint aligned with the
      // scroll view's compact-header snap position.
      // Cubic ease-out moves immediately from the expanded state, then eases
      // into the compact stop. Reversing from compact therefore stays compact
      // until the content has moved far enough back toward the top.
      collapseEasePower: 3,
      subtitleRevealProgress: 0.14,
      progressiveBlur: {
        progressStops: [0, 0.35, 0.72, 1],
        opacityStops: [0.14, 0.3, 0.65, 0.92],
        intensity: 76,
      },
    },
  },
} as const;
