import React, { forwardRef } from "react";
import type {
  GestureResponderEvent,
  PressableProps as NativePressableProps,
} from "react-native";
import { PressableFeedback } from "heroui-native";
import { resolvePressableRenderProp } from "@/utils/pressableRenderProp";

type PlatformPressableProps = Omit<NativePressableProps, "disabled"> & {
  disabled?: boolean;
};

/**
 * App-owned press actions on Android use HeroNative's `PressableFeedback`: it
 * gives the press-scale micro-interaction without imposing a button's layout,
 * so cards and rows keep the layout they are authored with.
 */
export const Pressable = forwardRef<any, PlatformPressableProps>(function PlatformPressable(
  {
    children,
    className,
    disabled,
    accessibilityRole,
    onPressIn,
    onPressOut,
    style,
    ...props
  },
  ref,
) {
  // Re-render on press only for callers that render from the press state.
  const tracksState =
    typeof style === "function" || typeof children === "function";
  const [pressed, setPressed] = React.useState(false);
  const state = { pressed, hovered: false };
  const resolvedStyle = resolvePressableRenderProp(style, state);
  const resolvedChildren = resolvePressableRenderProp(children, state);

  const handlePressIn = (event: GestureResponderEvent) => {
    if (tracksState) setPressed(true);
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    if (tracksState) setPressed(false);
    onPressOut?.(event);
  };

  return (
    <PressableFeedback {...({
      ...props,
      ref,
      isDisabled: disabled,
      accessibilityRole: accessibilityRole ?? "button",
      accessibilityState: { ...props.accessibilityState, disabled: !!disabled },
      onPressIn: handlePressIn,
      onPressOut: handlePressOut,
      style: resolvedStyle,
      className,
    } as any)}>
      {resolvedChildren as React.ReactNode}
    </PressableFeedback>
  );
});

Pressable.displayName = "HeroNativePlatformPressable";
