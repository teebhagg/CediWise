import { useEffect, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";

import type { KwadwoMood } from "./kwadwoPoses";

/** Holds `before` for a moment, then reacts. Goes straight to the reaction when motion is reduced. */
export function useKwadwoReaction(before: KwadwoMood, reaction: KwadwoMood, delayMs: number): KwadwoMood {
  const reduceMotion = useReducedMotion();
  const [reacted, setReacted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReacted(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);
  return reacted || reduceMotion ? reaction : before;
}
