/** Fill and hairline that mark Android header controls as tappable. */
export const ANDROID_HEADER_BUTTON_BG = "#23272F";
export const ANDROID_HEADER_BUTTON_BORDER = "rgba(148,163,184,0.3)";

/** Circle for route-specific Android header triggers. */
export const ANDROID_HEADER_CIRCLE = {
  width: 44,
  height: 44,
  borderRadius: 22,
  alignItems: "center" as const,
  justifyContent: "center" as const,
  backgroundColor: ANDROID_HEADER_BUTTON_BG,
  borderWidth: 1,
  borderColor: ANDROID_HEADER_BUTTON_BORDER,
};
