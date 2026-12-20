import React from "react";
import { Stack, useNavigation } from "expo-router";

import { IOSHeaderButton, performHeaderHaptic } from "@/components/header/IOSHeaderButton";
import {
  isHeaderButton,
  type HeaderButtonSpec,
  type HeaderControlSpec,
} from "@/components/header/headerTypes";

const TINT = "#F8FAFC";

/** One control as an Expo toolbar item. Stack.Toolbar only reads direct children, so this is a plain function. */
function toolbarItem(control: HeaderControlSpec, separate: boolean) {
  // Status pills and spinners sit outside any glass bubble.
  if (!isHeaderButton(control)) {
    return (
      <Stack.Toolbar.View key={control.id} hidesSharedBackground>
        {control.content}
      </Stack.Toolbar.View>
    );
  }
  // UIKit draws white on a prominent bar item. Green buttons need black content,
  // so they are SwiftUI glass buttons in their own bubble.
  if (control.variant === "primary") {
    return (
      <Stack.Toolbar.View key={control.id} hidesSharedBackground>
        <IOSHeaderButton standalone button={control} />
      </Stack.Toolbar.View>
    );
  }
  const press = (run: () => void) => () => {
    void performHeaderHaptic(control.haptic);
    run();
  };
  const icon = control.label ? undefined : control.systemImage;
  if (control.menuItems?.length) {
    return (
      <Stack.Toolbar.Menu
        key={control.id}
        icon={icon}
        accessibilityLabel={control.accessibilityLabel}
        disabled={control.disabled}
        separateBackground={separate}>
        {control.menuItems.map((item) => (
          <Stack.Toolbar.MenuAction key={item.label} icon={item.systemImage} onPress={press(item.onPress)}>
            {item.label}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
    );
  }
  return (
    <Stack.Toolbar.Button
      key={control.id}
      icon={icon}
      accessibilityLabel={control.accessibilityLabel}
      disabled={control.disabled}
      separateBackground={separate}
      onPress={press(control.onPress)}>
      {control.label ?? (control.badge != null ? (
        <Stack.Toolbar.Badge>{String(control.badge)}</Stack.Toolbar.Badge>
      ) : null)}
    </Stack.Toolbar.Button>
  );
}

/** Items in reading order, with a gap between bubbles that must not merge. */
function toolbarItems(controls: HeaderControlSpec[], separate: boolean) {
  return controls.flatMap((control, index) => {
    const previous = controls[index - 1];
    const split =
      !!previous &&
      isHeaderButton(previous) &&
      isHeaderButton(control) &&
      (separate || (previous.variant === "primary") !== (control.variant === "primary"));
    const item = toolbarItem(control, separate);
    return split
      ? [<Stack.Toolbar.Spacer key={`gap-${control.id}`} width={8} />, item]
      : [item];
  });
}

/**
 * The only iOS 26+ navigation bar in the app: the screen's native stack header,
 * set up through Expo Router. StandardHeader and ExpandedHeader both render it.
 */
export function NativeHeader({
  title,
  leading,
  actions,
  largeTitle = false,
  separate = true,
  tabRoot = false,
}: {
  title: string;
  leading?: HeaderControlSpec;
  actions: HeaderControlSpec[];
  largeTitle?: boolean;
  separate?: boolean;
  /** Tab roots take their bar look from NativeTabStack; only the title and items are set. */
  tabRoot?: boolean;
}) {
  const navigation = useNavigation();
  // UIKit draws its own back button only when this stack has a previous route. A nested
  // route can also be its stack's first screen, so it keeps an explicit back control.
  const systemBack =
    !!leading &&
    isHeaderButton(leading) &&
    leading.nativeBackButton === true &&
    (navigation.getState()?.index ?? 0) > 0;

  return (
    <>
      <Stack.Screen
        options={tabRoot ? { title, headerLargeTitle: true } : {
          headerShown: true,
          title,
          // Content lays out under the bar; screens offset it themselves.
          headerTransparent: true,
          headerLargeTitle: largeTitle,
          headerTintColor: TINT,
          headerTitleStyle: { color: TINT },
          headerLargeTitleStyle: { color: TINT },
          headerBackVisible: systemBack,
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      {leading && !systemBack ? (
        <Stack.Toolbar placement="left">{toolbarItem(leading, false)}</Stack.Toolbar>
      ) : null}
      {actions.length ? (
        <Stack.Toolbar placement="right">{toolbarItems(actions, separate)}</Stack.Toolbar>
      ) : null}
    </>
  );
}
