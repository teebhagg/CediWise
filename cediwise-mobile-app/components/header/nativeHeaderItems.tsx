import React from "react";
import type { NativeStackNavigationOptions } from "expo-router";

import {
  IOSHeaderButton,
  performHeaderHaptic,
} from "@/components/header/IOSHeaderButton";
import {
  isHeaderButton,
  type HeaderButtonSpec,
  type HeaderControlSpec,
} from "@/components/header/headerTypes";

type HeaderItem = ReturnType<
  NonNullable<NativeStackNavigationOptions["unstable_headerRightItems"]>
>[number];

/**
 * A clear header control as a real UIKit bar button item, so iOS draws the glass.
 */
function toButtonItem(button: HeaderButtonSpec, separate: boolean): HeaderItem {
  const label = button.label ?? "";
  const icon = !label && button.systemImage
    ? ({ type: "sfSymbol", name: button.systemImage } as const)
    : undefined;
  const shared = {
    label,
    labelStyle: { fontWeight: "400" },
    icon,
    accessibilityLabel: button.accessibilityLabel,
    disabled: button.disabled,
    identifier: button.morphId,
    ...(button.badge != null ? { badge: { value: button.badge } } : null),
    sharesBackground: !separate,
  };

  if (button.menuItems?.length) {
    return {
      ...shared,
      type: "menu",
      menu: {
        items: button.menuItems.map((item) => ({
          type: "action" as const,
          label: item.label,
          icon: item.systemImage
            ? ({ type: "sfSymbol", name: item.systemImage } as const)
            : undefined,
          onPress: () => {
            void performHeaderHaptic(button.haptic);
            item.onPress();
          },
        })),
      },
    };
  }

  return {
    ...shared,
    type: "button",
    onPress: () => {
      void performHeaderHaptic(button.haptic);
      button.onPress();
    },
  };
}

/** `controls` are in reading order (left to right). */
export function toNativeHeaderItems(
  controls: HeaderControlSpec[],
  { separate = false } = {},
): HeaderItem[] {
  return controls.flatMap((control, index): HeaderItem[] => {
    // Non-button content (status pills, spinners) sits outside any glass bubble.
    // UIKit draws white on a prominent bar item. Green buttons need black
    // content, so they are SwiftUI glass buttons in their own bubble.
    const item: HeaderItem = isHeaderButton(control)
      ? control.variant === "primary"
        ? {
            type: "custom",
            element: (
              <IOSHeaderButton key={control.id} standalone button={control} />
            ),
            hidesSharedBackground: true,
          }
        : toButtonItem(control, separate)
      : {
          type: "custom",
          element: <React.Fragment key={control.id}>{control.content}</React.Fragment>,
          hidesSharedBackground: true,
        };
    const previous = controls[index - 1];
    const splitFromPrevious =
      !!previous &&
      isHeaderButton(previous) &&
      isHeaderButton(control) &&
      (separate || (previous.variant === "primary") !== (control.variant === "primary"));
    return splitFromPrevious ? [{ type: "spacing", spacing: 8 }, item] : [item];
  });
}
