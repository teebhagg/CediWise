import type { SmartTip, SmartTipScreen } from "@/types/smartTip";
import type { UserTier } from "@/utils/tierGate";

export type PickSmartTipInput = {
  tips: SmartTip[];
  /** kind -> ISO time until which that kind is muted. */
  mutedUntilByKind: Record<string, string>;
  tier: UserTier;
  now: Date;
  /** When given, only tips for this screen are considered. */
  screen?: SmartTipScreen;
};

/** Free plan: Home only, and no change previews. */
const FREE_SCREENS: readonly SmartTipScreen[] = ["home"];

/**
 * Returns the one tip to show, or null. Same inputs always give the same tip.
 */
export function pickSmartTip(input: PickSmartTipInput): SmartTip | null {
  const { tips, mutedUntilByKind, tier, now, screen } = input;
  const candidates = tips.filter((tip) => {
    if (screen && tip.screen !== screen) return false;
    if (tier === "free") {
      if (!FREE_SCREENS.includes(tip.screen)) return false;
      if (tip.action?.run === "preview") return false;
    }
    const mutedUntil = mutedUntilByKind[tip.kind];
    if (mutedUntil && Date.parse(mutedUntil) > now.getTime()) return false;
    return true;
  });
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return sorted[0];
}
