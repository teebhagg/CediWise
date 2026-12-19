import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  useId,
} from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useNavigation, useRoute } from "expo-router";

import { isIOS26OrLater } from "@/components/header/IOSHeaderButton";
import { toNativeHeaderItems } from "@/components/header/nativeHeaderItems";
import { isHeaderButton, type ScreenHeaderConfig } from "@/components/header/headerTypes";

interface HeaderRegistration {
  config: ScreenHeaderConfig;
  focused: boolean;
  depth: number;
}

export interface HeaderTransition {
  navigatorKey: string;
  source: ScreenHeaderConfig;
  destination: ScreenHeaderConfig | null;
  closing: boolean;
  targetRouteKey?: string;
  id: number;
}

export interface IOSHeaderCoordinatorSnapshot {
  active: ScreenHeaderConfig | null;
  transition: HeaderTransition | null;
  animationId: number;
}

export interface IOSHeaderExpandedHeightSnapshot {
  scrollY?: ScreenHeaderConfig["scrollY"];
  expandedHeight?: number;
}

interface IOSHeaderCoordinatorAPI {
  registerHeader: (
    config: ScreenHeaderConfig,
    focused: boolean,
    depth: number,
  ) => () => void;
  updateHeader: (
    config: ScreenHeaderConfig,
    focused: boolean,
    depth: number,
  ) => void;
  beginTransition: (args: {
    navigatorKey: string;
    sourceRouteKey: string;
    closing: boolean;
    targetRouteKey?: string;
  }) => void;
  finishTransition: (navigatorKey: string) => void;
  cancelTransition: (navigatorKey: string) => void;
}

export type IOSHeaderConfigInput = Omit<
  ScreenHeaderConfig,
  "routeKey" | "navigatorKey" | "instanceToken"
>;

const CoordinatorAPIContext = createContext<IOSHeaderCoordinatorAPI | null>(null);
const CoordinatorSnapshotContext = createContext<IOSHeaderCoordinatorSnapshot>({
  active: null,
  transition: null,
  animationId: 0,
});
const HeaderExpandedHeightContext = createContext<IOSHeaderExpandedHeightSnapshot>({});
const HeaderRootInsetContext = createContext<number | null>(null);

type HeaderNavigationTarget = {
  getState?: () => { type?: string; index?: number };
  getParent?: () => HeaderNavigationTarget | undefined;
  setOptions?: (options: Record<string, unknown>) => void;
};

function getHeaderStackNavigation(
  navigation: HeaderNavigationTarget,
): HeaderNavigationTarget {
  let current: HeaderNavigationTarget | undefined = navigation;
  while (current) {
    if (current.getState?.().type === "stack") return current;
    current = current.getParent?.();
  }
  return navigation;
}

function chooseFocusedHeader(
  registrations: Map<string, HeaderRegistration>,
): HeaderRegistration | null {
  const focused = [...registrations.values()]
    .filter((registration) => registration.focused)
    .sort((a, b) => b.depth - a.depth);
  return focused[0] ?? null;
}

export function IOSHeaderCoordinatorProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const rootInsetTop = useSafeAreaInsets().top;
  const registrationsRef = useRef(new Map<string, HeaderRegistration>());
  const transitionRef = useRef<HeaderTransition | null>(null);
  const forcedRouteKeyRef = useRef<string | null>(null);
  const animationIdRef = useRef(0);
  const snapshotRef = useRef<IOSHeaderCoordinatorSnapshot>({
    active: null,
    transition: null,
    animationId: 0,
  });
  const [snapshot, setSnapshot] = useState<IOSHeaderCoordinatorSnapshot>(() => ({
    active: null,
    transition: null,
    animationId: 0,
  }));
  const expandedHeightSnapshotRef = useRef<IOSHeaderExpandedHeightSnapshot>({});
  const [expandedHeightSnapshot, setExpandedHeightSnapshot] =
    useState<IOSHeaderExpandedHeightSnapshot>(() => ({}));

  const publish = useCallback(
    (next: IOSHeaderCoordinatorSnapshot) => {
      snapshotRef.current = next;
      setSnapshot(next);
      const selected = next.transition?.destination ?? next.active;
      const nextHeightSnapshot: IOSHeaderExpandedHeightSnapshot = {
        scrollY: selected?.scrollY,
        expandedHeight: selected?.expandedHeight,
      };
      const previousHeightSnapshot = expandedHeightSnapshotRef.current;
      if (
        previousHeightSnapshot.scrollY !== nextHeightSnapshot.scrollY ||
        previousHeightSnapshot.expandedHeight !== nextHeightSnapshot.expandedHeight
      ) {
        expandedHeightSnapshotRef.current = nextHeightSnapshot;
        setExpandedHeightSnapshot(nextHeightSnapshot);
      }
    },
    [],
  );

  const refresh = useCallback(() => {
    const selected = chooseFocusedHeader(registrationsRef.current);
    let active = selected?.config.visible ? selected.config : null;
    const transition = transitionRef.current;

    if (forcedRouteKeyRef.current) {
      const forced = registrationsRef.current.get(forcedRouteKeyRef.current);
      if (forced?.focused) {
        active = forced.config.visible ? forced.config : null;
        forcedRouteKeyRef.current = null;
      } else if (forced) {
        active = forced.config.visible ? forced.config : null;
      }
    }

    if (transition) {
      const sourceRegistration = registrationsRef.current.get(transition.source.routeKey);
      if (sourceRegistration?.config.instanceToken === transition.source.instanceToken) {
        transition.source = sourceRegistration.config;
      }

      const destinationCandidate = selected?.config ?? null;
      const candidateMayBeDestination =
        destinationCandidate &&
        destinationCandidate.routeKey !== transition.source.routeKey &&
        (transition.closing || (selected?.depth ?? 0) >=
          (registrationsRef.current.get(transition.source.routeKey)?.depth ?? 0));
      const targetMatches =
        !transition.targetRouteKey ||
        destinationCandidate?.routeKey === transition.targetRouteKey;

      if (candidateMayBeDestination && targetMatches) {
        transition.destination = destinationCandidate;
        active = destinationCandidate;
      } else {
        transition.destination = null;
        active = transition.source.visible ? transition.source : null;
      }
    }

    const previous = snapshotRef.current;
    const oldRouteKey = previous.transition?.destination?.routeKey ?? previous.active?.routeKey ?? null;
    const nextRouteKey = active?.routeKey ?? null;
    if (oldRouteKey !== nextRouteKey) animationIdRef.current += 1;

    publish({
      active,
      transition,
      animationId: animationIdRef.current,
    });
  }, [publish]);

  const registerHeader = useCallback(
    (config: ScreenHeaderConfig, focused: boolean, depth: number) => {
      registrationsRef.current.set(config.routeKey, { config, focused, depth });
      refresh();
      return () => {
        const registration = registrationsRef.current.get(config.routeKey);
        if (registration?.config.instanceToken !== config.instanceToken) return;
        registrationsRef.current.delete(config.routeKey);
        refresh();
      };
    },
    [refresh],
  );

  const updateHeader = useCallback(
    (config: ScreenHeaderConfig, focused: boolean, depth: number) => {
      const registration = registrationsRef.current.get(config.routeKey);
      if (registration?.config.instanceToken !== config.instanceToken) return;
      registrationsRef.current.set(config.routeKey, { config, focused, depth });
      refresh();
    },
    [refresh],
  );

  const beginTransition = useCallback(
    ({ navigatorKey, sourceRouteKey, closing, targetRouteKey }: {
      navigatorKey: string;
      sourceRouteKey: string;
      closing: boolean;
      targetRouteKey?: string;
    }) => {
      const current = snapshotRef.current.active;
      const source =
        (current?.routeKey === sourceRouteKey ? current : null) ??
        registrationsRef.current.get(sourceRouteKey)?.config ??
        current;
      if (!source || source.navigatorKey !== navigatorKey) return;

      const id = (transitionRef.current?.id ?? 0) + 1;
      const transition: HeaderTransition = {
        navigatorKey,
        source,
        destination: null,
        closing,
        targetRouteKey,
        id,
      };
      transitionRef.current = transition;
      forcedRouteKeyRef.current = null;
      animationIdRef.current += 1;
      publish({ active: source.visible ? source : null, transition, animationId: animationIdRef.current });
    },
    [publish],
  );

  const finishTransition = useCallback(
    (navigatorKey: string) => {
      if (transitionRef.current?.navigatorKey !== navigatorKey) return;
      transitionRef.current = null;
      forcedRouteKeyRef.current = null;
      refresh();
    },
    [refresh],
  );

  const cancelTransition = useCallback(
    (navigatorKey: string) => {
      const transition = transitionRef.current;
      if (transition?.navigatorKey !== navigatorKey) return;
      transitionRef.current = null;
      forcedRouteKeyRef.current = transition.source.routeKey;
      animationIdRef.current += 1;
      publish({
        active: transition.source.visible ? transition.source : null,
        transition: null,
        animationId: animationIdRef.current,
      });
      refresh();
    },
    [publish, refresh],
  );

  const api = useMemo<IOSHeaderCoordinatorAPI>(
    () => ({ registerHeader, updateHeader, beginTransition, finishTransition, cancelTransition }),
    [registerHeader, updateHeader, beginTransition, finishTransition, cancelTransition],
  );

  return (
    <CoordinatorAPIContext.Provider value={api}>
      <CoordinatorSnapshotContext.Provider value={snapshot}>
        <HeaderRootInsetContext.Provider value={rootInsetTop}>
          <HeaderExpandedHeightContext.Provider value={expandedHeightSnapshot}>
            {children}
          </HeaderExpandedHeightContext.Provider>
        </HeaderRootInsetContext.Provider>
      </CoordinatorSnapshotContext.Provider>
    </CoordinatorAPIContext.Provider>
  );
}

export function useIOSHeaderCoordinator(): IOSHeaderCoordinatorAPI {
  const api = useContext(CoordinatorAPIContext);
  if (!api) throw new Error("iOS header registrations must be inside IOSHeaderCoordinatorProvider");
  return api;
}

export function useIOSHeaderCoordinatorSnapshot(): IOSHeaderCoordinatorSnapshot {
  return useContext(CoordinatorSnapshotContext);
}

export function useIOSHeaderRootInsetTop(): number | null {
  return useContext(HeaderRootInsetContext);
}

export function useIOSHeaderExpandedHeightSnapshot(): IOSHeaderExpandedHeightSnapshot {
  return useContext(HeaderExpandedHeightContext);
}

/** Registers a route's current header and forwards native-stack transition events. */
export function useIOSHeaderRegistration(input: IOSHeaderConfigInput): void {
  const api = useIOSHeaderCoordinator();
  const navigation = useNavigation();
  const headerNavigation = getHeaderStackNavigation(
    navigation as unknown as HeaderNavigationTarget,
  );
  const route = useRoute();
  const focused = useIsFocused();
  const generatedId = useId();
  const instanceToken = useMemo(() => `ios-header-${generatedId}`, [generatedId]);
  const routeKey = route.key;
  const navigatorKey = String(navigation.getState()?.key ?? "unknown-navigator");
  const focusedRef = useRef(focused);

  let depth = 0;
  let parent = navigation.getParent();
  while (parent) {
    depth += 1;
    parent = parent.getParent();
  }

  const config: ScreenHeaderConfig = {
    ...input,
    routeKey,
    navigatorKey,
    instanceToken,
  };
  const configRef = useRef(config);

  useLayoutEffect(() => {
    focusedRef.current = focused;
    configRef.current = config;
  });

  useEffect(() => {
    if (Platform.OS !== "ios") return undefined;
    return api.registerHeader(configRef.current, focusedRef.current, depth);
  }, [api, depth, navigatorKey, routeKey, instanceToken]);

  useLayoutEffect(() => {
    if (Platform.OS !== "ios") return;
    api.updateHeader(config, focused, depth);
  });

  useLayoutEffect(() => {
    if (Platform.OS !== "ios") return;
    if (!isIOS26OrLater()) {
      navigation.setOptions({ headerShown: false });
      return;
    }
    // Tab screens that own a native stack header set their own options (ExpandedHeader nativeTabTitle).
    if (input.nativeTabTitle) return;
    // Tab routes share their parent stack screen's header, so inactive tabs must
    // never overwrite the selected tab's native header configuration. Routes in
    // a stack each own a header and can update their outgoing button geometry.
    if (!focused && navigation.getState()?.type !== "stack") return;
    const leading = input.leading;
    const actions = input.actions;
    // UIKit draws its native back button only when this stack has a previous
    // route. A nested route can also be the stack's initial screen (for example
    // /budget/categories opened from a tab), so keep the same plain SwiftUI back
    // control visible in that case and let it call router.back().
    const stackIndex = headerNavigation.getState?.().index ?? 0;
    const useSystemBackButton =
      !!leading &&
      isHeaderButton(leading) &&
      leading.nativeBackButton === true &&
      stackIndex > 0;
    const leadingItems = leading && !useSystemBackButton
      ? toNativeHeaderItems([leading])
      : [];
    const trailingItems = toNativeHeaderItems(actions, {
      separate: input.iosSeparateActions,
    });
    headerNavigation.setOptions?.({
      headerShown: input.visible,
      // A transparent bar with no custom background or blur effect lets iOS 26
      // draw its own progressive blur where content scrolls under the bar.
      headerTransparent: true,
      headerStyle: { backgroundColor: "transparent" },
      headerBackground: undefined,
      headerBlurEffect: undefined,
      // Expanded titles are drawn by the Skia header overlay so their scale is
      // driven directly by the active scroll value.
      title: input.expandedTitle ? "" : input.title,
      headerLargeTitleEnabled: input.nativeLargeTitle === true,
      headerTintColor: "#F8FAFC",
      headerTitleStyle: { color: "#F8FAFC" },
      headerLargeTitleStyle: { color: "#F8FAFC" },
      headerLeft: undefined,
      headerRight: undefined,
      unstable_headerLeftItems: leadingItems.length ? () => leadingItems : undefined,
      unstable_headerRightItems: trailingItems.length ? () => trailingItems : undefined,
      // Prefer UIKit's native back item when the owning stack has a prior route.
      headerBackVisible: useSystemBackButton,
      headerBackButtonDisplayMode: "minimal",
      headerShadowVisible: false,
      headerLargeTitleShadowVisible: false,
      scrollEdgeEffects: {
        top: "soft",
        bottom: "automatic",
        left: "automatic",
        right: "automatic",
      },
    });
  }, [focused, headerNavigation, input, navigation]);

  useEffect(() => {
    if (Platform.OS !== "ios") return undefined;
    const transitionNavigation = navigation as unknown as {
      addListener: (
        eventName: string,
        listener: (event: {
          target?: string;
          data?: { closing?: boolean };
        }) => void,
      ) => () => void;
    };
    const removeStart = transitionNavigation.addListener("transitionStart", (event) => {
      if (!focusedRef.current) return;
      const targetRouteKey =
        event.target && event.target !== routeKey ? event.target : undefined;
      api.beginTransition({
        navigatorKey,
        sourceRouteKey: routeKey,
        closing: !!event.data?.closing,
        targetRouteKey,
      });
    });
    const removeEnd = transitionNavigation.addListener("transitionEnd", () => {
      api.finishTransition(navigatorKey);
    });
    const removeCancel = transitionNavigation.addListener("gestureCancel", () => {
      api.cancelTransition(navigatorKey);
    });
    return () => {
      removeStart();
      removeEnd();
      removeCancel();
    };
  }, [api, navigation, navigatorKey, routeKey]);
}
