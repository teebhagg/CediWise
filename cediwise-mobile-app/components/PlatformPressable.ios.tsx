import React, { forwardRef } from "react";
import { StyleSheet } from "react-native";
import type {
  ViewStyle,
  GestureResponderEvent,
  PressableProps as NativePressableProps,
} from "react-native";
import { Button as HeroUIButton } from "heroui-native";
import { resolvePressableRenderProp } from "@/utils/pressableRenderProp";

type PlatformPressableProps = Omit<NativePressableProps, "disabled"> & {
  disabled?: boolean;
};

// HeroNative buttons centre a single row. Restore React Native's Pressable
// layout (stretched column) so authored content keeps its shape.
const resetLayout = "flex-col items-stretch justify-start h-auto min-h-0 w-auto min-w-0 gap-0 rounded-none border-0 bg-transparent p-0";
const AUTHORED_X_PADDING = /(^|[\s:])!?(p|px|pl|pr|ps|pe)-/;

/** App-owned press actions use HeroNative on iOS while retaining their authored layout. */
export const Pressable = forwardRef<any, PlatformPressableProps>(function PlatformPressable(
  {
    children,
    className,
    disabled,
    accessibilityRole,
    onPressIn,
    onPressOut,
    onHoverIn,
    onHoverOut,
    style,
    ...props
  },
  ref,
) {
  const [pressed, setPressed] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const state = { pressed, hovered };
  const resolvedStyle = resolvePressableRenderProp(style, state);
  const resolvedChildren = resolvePressableRenderProp(children, state);

  // The HeroNative size class sets `padding-inline`, which outranks a `padding`
  // style. Unless classes set it, restate the authored style value (or none).
  const flat = (StyleSheet.flatten(resolvedStyle) ?? {}) as ViewStyle;
  const inlinePadding = AUTHORED_X_PADDING.test(className ?? "")
    ? undefined
    : {
        paddingInline:
          flat.paddingInline ?? flat.paddingHorizontal ?? flat.padding ?? 0,
      };

  const handlePressIn = (event: GestureResponderEvent) => {
    setPressed(true);
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    setPressed(false);
    onPressOut?.(event);
  };

  const handleHoverIn: NonNullable<NativePressableProps["onHoverIn"]> = (event) => {
    setHovered(true);
    onHoverIn?.(event);
  };

  const handleHoverOut: NonNullable<NativePressableProps["onHoverOut"]> = (event) => {
    setHovered(false);
    onHoverOut?.(event);
  };

  return (
    <HeroUIButton {...({
      ...props,
      ref,
      variant: "ghost",
      // The default highlight is a square overlay that ignores card corners.
      feedbackVariant: "scale",
      size: "sm",
      isDisabled: disabled,
      accessibilityRole: accessibilityRole ?? "button",
      onPressIn: handlePressIn,
      onPressOut: handlePressOut,
      onHoverIn: handleHoverIn,
      onHoverOut: handleHoverOut,
      style: inlinePadding ? [resolvedStyle, inlinePadding] : resolvedStyle,
      className: [resetLayout, className].filter(Boolean).join(" "),
    } as any)}>
      {resolvedChildren as React.ReactNode}
    </HeroUIButton>
  );
});

Pressable.displayName = "HeroNativePlatformPressable";
