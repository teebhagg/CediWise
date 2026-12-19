import { radius, smoothCorners } from "@/constants/radius";
import { Easing } from "react-native-reanimated";

/** One surface, one accent, one radius scale. Rose appears only for "scam" and "wrong". */
export const c = {
  surface: "#121621",
  raised: "#1C2231",
  line: "rgba(255,255,255,0.07)",
  ink: "#F8FAFC",
  body: "#CBD5E1",
  muted: "#8A97AB",
  accent: "#10B981",
  onAccent: "#000000",
  danger: "#FB7185",
} as const;

export const font = {
  regular: "Figtree-Regular",
  medium: "Figtree-Medium",
  bold: "Figtree-Bold",
} as const;

export const card = { backgroundColor: c.surface, borderRadius: radius.card, ...smoothCorners } as const;
export const capsule = { borderRadius: radius.pill, ...smoothCorners } as const;
export const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
