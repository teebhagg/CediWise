import * as Haptics from "expo-haptics";
import {
  Button,
  Host,
  HStack,
  Image,
  Menu,
  Text,
} from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  buttonBorderShape,
  buttonStyle,
  disabled,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  matchedGeometryEffect,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import React from "react";
import { Platform } from "react-native";

import { DESIGN_TOKENS } from "@/constants/designTokens";
import type { HeaderButtonSpec } from "./headerTypes";

export function isIOS26OrLater(): boolean {
  if (Platform.OS !== "ios") return false;
  const majorVersion = Number.parseInt(String(Platform.Version), 10);
  return Number.isFinite(majorVersion) && majorVersion >= 26;
}

export async function performHeaderHaptic(
  kind: HeaderButtonSpec["haptic"],
): Promise<void> {
  if (!kind) return;
  try {
    if (kind === "success") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return;
    }
    await Haptics.impactAsync(
      kind === "medium"
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light,
    );
  } catch {
    // Haptics are an enhancement; native button actions must still run.
  }
}

export function getIOSHeaderButtonWidth(
  button: Pick<HeaderButtonSpec, "label" | "width">,
): number {
  if (button.width != null) return Math.max(44, button.width);
  if (!button.label) return 44;

  const labelWidth = Array.from(button.label).reduce((width, character) => {
    if ("ilI'`.,:;!| ".includes(character)) return width + 4;
    if ("MW@%&".includes(character)) return width + 9;
    return width + 7;
  }, 38);
  return Math.max(64, Math.min(164, Math.ceil(labelWidth)));
}

export interface IOSHeaderButtonProps {
  button: HeaderButtonSpec;
  namespaceId?: string;
  morphId?: string;
  /** Wrap in its own SwiftUI host. Omit when already inside one. */
  standalone?: boolean;
}

/** Padding SwiftUI adds around a glass button label. */
const GLASS_INSET = 14;

/**
 * A native SwiftUI header button for places with no navigation bar (sheets,
 * full-screen panels). Clear Liquid Glass by default, green when primary.
 */
export function IOSHeaderButton({
  button,
  namespaceId,
  morphId,
  standalone = false,
}: IOSHeaderButtonProps) {
  const width = getIOSHeaderButtonWidth(button);
  const primary = button.variant === "primary";
  const ios26OrLater = isIOS26OrLater();
  const iconOnly = !button.label;
  const foreground = primary
    ? DESIGN_TOKENS.colors.onHeaderAccent
    : "#F8FAFC";
  const modifiers = [
    buttonStyle(
      ios26OrLater
        ? primary ? "glassProminent" : "glass"
        : primary ? "borderedProminent" : "bordered",
    ),
    buttonBorderShape(iconOnly ? "circle" : "capsule"),
    ...(primary ? [tint(DESIGN_TOKENS.colors.headerAccent)] : []),
    accessibilityLabel(button.accessibilityLabel),
    disabled(!!button.disabled),
    ...(morphId && namespaceId && ios26OrLater
      ? [matchedGeometryEffect(morphId, namespaceId, { properties: "frame" })]
      : []),
  ];
  const label = (
    <HStack
      modifiers={[
        frame({
          width: width - GLASS_INSET,
          height: DESIGN_TOKENS.controls.headerButtonSize - GLASS_INSET,
        }),
      ]}
    >
      {iconOnly ? (
        <Image
          systemName={button.systemImage ?? "ellipsis"}
          size={17}
          color={foreground}
        />
      ) : (
        <Text
          modifiers={[
            font({ size: 15, weight: "regular" }),
            foregroundStyle(foreground),
            lineLimit(1),
          ]}
        >
          {button.label ?? ""}
        </Text>
      )}
    </HStack>
  );

  const control = button.menuItems?.length ? (
    <Menu label={label} modifiers={modifiers}>
      {button.menuItems.map((item) => (
        <Button
          key={item.label}
          label={item.label}
          systemImage={item.systemImage}
          onPress={() => {
            void performHeaderHaptic(button.haptic);
            item.onPress();
          }}
        />
      ))}
    </Menu>
  ) : (
    <Button
      modifiers={modifiers}
      onPress={() => {
        void performHeaderHaptic(button.haptic);
        button.onPress();
      }}
    >
      {label}
    </Button>
  );

  if (!standalone) return control;
  return (
    <Host
      matchContents
      style={{ minWidth: width, minHeight: DESIGN_TOKENS.controls.headerButtonSize }}
    >
      {control}
    </Host>
  );
}
