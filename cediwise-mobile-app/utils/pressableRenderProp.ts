import type { PressableStateCallbackType } from "react-native";

/** Resolves a React Native Pressable render prop for a HeroNative button state. */
export function resolvePressableRenderProp<T>(
  value: T | ((state: PressableStateCallbackType) => T),
  state: PressableStateCallbackType,
): T {
  return typeof value === "function"
    ? (value as (state: PressableStateCallbackType) => T)(state)
    : value;
}
