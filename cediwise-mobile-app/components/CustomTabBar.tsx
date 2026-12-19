import { GlassView } from "@/components/GlassView";
import { ButtonText } from "@/components/ButtonText";
import type { Tabs } from "expo-router";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useMemo } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { TourZone } from "react-native-lumen";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Shaped like the iOS tab bar: a capsule bar with a capsule selection.
const H_MARGIN = 16;
const PADDING = 6;
const BAR_HEIGHT = 68;
const BAR_RADIUS = BAR_HEIGHT / 2;
const INDICATOR_HEIGHT = BAR_HEIGHT - PADDING * 2;
const INDICATOR_RADIUS = INDICATOR_HEIGHT / 2;

const INDICATOR_MAX_WIDTH = 104;
const INDICATOR_MIN_WIDTH = 30;
const BORDER = "rgba(255,255,255,0.12)";
const BORDER_IOS = "rgba(255,255,255,0.14)";
const ACTIVE = "#22C55E";
const INACTIVE = "#E2E8F0";
const INDICATOR_FILL = "rgba(255,255,255,0.12)";

const SPRING = { damping: 18, stiffness: 220, mass: 0.6 } as const;

type BottomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

export function CustomTabBar(props: BottomTabBarProps) {
  const { state, descriptors, navigation } = props;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const visibleRoutes = useMemo(() => {
    return state.routes.filter((route) => {
      const { options } = descriptors[route.key];
      return (options as any).href !== null;
    });
  }, [state.routes, descriptors]);

  const tabCount = visibleRoutes.length;
  const usableWidth = Math.max(0, width - H_MARGIN * 2 - PADDING * 2);
  const step = tabCount > 0 ? usableWidth / tabCount : 0;

  const indicatorWidth = useMemo(() => {
    // Keep the active pill from becoming comically wide on tablets.
    return Math.min(INDICATOR_MAX_WIDTH, Math.max(56, step));
  }, [step]);

  const x = useSharedValue(0);

  const indicatorX = useCallback(
    (index: number) =>
      H_MARGIN +
      PADDING +
      step * index +
      Math.max(0, (step - indicatorWidth) / 2),
    [indicatorWidth, step],
  );

  useEffect(() => {
    const activeRouteKey = state.routes[state.index]?.key;
    const visibleIndex = visibleRoutes.findIndex(r => r.key === activeRouteKey);
    if (visibleIndex === -1) return;

    x.value = withSpring(indicatorX(visibleIndex), SPRING);
  }, [indicatorX, state.index, state.routes, visibleRoutes, x]);

  const indicatorStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: x.value }],
    };
  });

  const barChrome = (
    <>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.indicator,
          indicatorStyle,
          {
            width: Math.max(INDICATOR_MIN_WIDTH, indicatorWidth),
            height: INDICATOR_HEIGHT,
            borderRadius: INDICATOR_RADIUS,
          },
        ]}
      />

      <View style={styles.row}>
        {visibleRoutes.map((route) => {
          const focused = state.routes[state.index]?.key === route.key;
          const { options } = descriptors[route.key];

          const label =
            options.tabBarLabel ??
            options.title ??
            route.name;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });

            if (!focused && !event.defaultPrevented) {
              // Move the selection first, so it answers the tap even while the
              // next screen is still rendering.
              x.value = withSpring(
                indicatorX(visibleRoutes.indexOf(route)),
                SPRING,
              );
              void Haptics.selectionAsync();
              requestAnimationFrame(() => navigation.navigate(route.name));
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: "tabLongPress",
              target: route.key,
            });
          };

          const icon = options.tabBarIcon?.({
            focused,
            color: focused ? ACTIVE : INACTIVE,
            size: 22,
          });

          const iconWithTour =
            route.name === "(budget)" ? (
              <TourZone
                stepKey="state1-home-budget-tab"
                name="Budget lives here"
                description="This tab is where CediWise turns your payday into a working budget and helps you manage it over time."
                shape="circle"
                zoneStyle={{ padding: 16 }}>
                <View collapsable={false}>{icon}</View>
              </TourZone>
            ) : (
              icon
            );

          return (
            <TabButton
              key={route.key}
              label={String(label)}
              focused={focused}
              onPress={onPress}
              onLongPress={onLongPress}>
              {iconWithTour}
            </TabButton>
          );
        })}
      </View>
    </>
  );

  return (
    <View
      pointerEvents="box-none"
      collapsable={false}
      style={[
        styles.wrapper,
        {
          paddingBottom: Math.max(insets.bottom, 10),
        },
      ]}>
      <TourZone
        stepKey="home-nav"
        name="Navigation"
        description="Switch between Home, Budget, Learn, and Business anytime."
        shape="rounded-rect"
        borderRadius={BAR_RADIUS}>
        {Platform.OS === "ios" ? (
          <View collapsable={false}>
            <GlassView intensity={30} tint="dark" style={styles.blurIos}>
              <View style={styles.borderIos} />
              {barChrome}
            </GlassView>
          </View>
        ) : (
          <View collapsable={false} style={styles.shadowContainer}>
            <View style={styles.background}>
              <View style={styles.border} />
              {barChrome}
            </View>
          </View>
        )}
      </TourZone>
    </View>
  );
}

function TabButton({
  focused,
  label,
  onPress,
  onLongPress,
  children,
}: {
  focused: boolean;
  label: string;
  onPress: () => void;
  onLongPress: () => void;
  children: React.ReactNode;
}) {
  const focus = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    focus.value = withSpring(focused ? 1 : 0, SPRING);
  }, [focus, focused]);

  const labelStyle = useAnimatedStyle(() => {
    const opacity = interpolate(focus.value, [0, 1], [0.6, 1]);
    return { opacity };
  });

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={label}>
      <View style={styles.iconWrap}>{children}</View>
      <Animated.View style={labelStyle}>
        <ButtonText
          style={[styles.label, { color: focused ? ACTIVE : INACTIVE }]}
          numberOfLines={1}>
          {label}
        </ButtonText>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: H_MARGIN,
    paddingBottom: 10,
    paddingTop: 0,
    elevation: 0,
  },
  background: {
    height: BAR_HEIGHT,
    borderRadius: BAR_RADIUS,
    padding: PADDING,
    backgroundColor: "#151518",
    overflow: "hidden",
  },
  blurIos: {
    height: BAR_HEIGHT,
    borderRadius: BAR_RADIUS,
    padding: PADDING,
    backgroundColor: "transparent",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
  borderIos: {
    ...StyleSheet.absoluteFill,
    borderRadius: BAR_RADIUS,
    borderWidth: 1,
    borderColor: BORDER_IOS,
  },
  shadowContainer: {
    borderRadius: BAR_RADIUS,
    // Premium Shadow for floating effect
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  border: {
    ...StyleSheet.absoluteFill,
    borderRadius: BAR_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BORDER,
  },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    // paddingHorizontal: 26,
  },
  indicator: {
    position: "absolute",
    top: (BAR_HEIGHT - INDICATOR_HEIGHT) / 2,
    left: -16,
    right: 0,
    backgroundColor: INDICATOR_FILL,
    borderRadius: INDICATOR_RADIUS,
  },
  item: {
    flex: 1,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: INDICATOR_RADIUS,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
  iconWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 11,
    letterSpacing: -0.2,
  },
});
