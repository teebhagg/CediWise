import { Button } from '@/components/PlatformButton';
/**
 * Shared dialog pattern: dark card, optional icon + title in the header,
 * description body, and vertically stacked full-width buttons (primary on top, secondary below).
 * Matches the phone confirmation / confirm flow design.
 */
import { buttonRadiusClass, smoothCorners } from "@/constants/radius";
import * as Haptics from "expo-haptics";
import { X } from "lucide-react-native";
import { Dialog, ScrollShadow } from "heroui-native";
import {
  ActivityIndicator,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BottomSheet, Group, Host, RNHostView } from "@expo/ui/swift-ui";
import {
  interactiveDismissDisabled as interactiveDismissDisabledModifier,
  presentationBackground,
  presentationDragIndicator,
} from "@expo/ui/swift-ui/modifiers";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView as KeyboardControllerAvoidingView, useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardCenteringScrollView } from "./common/KeyboardCenteringScrollView";

import { GlassView } from "@/components/GlassView";

/** Module-level so the iOS branch does not narrow `Platform.OS` for the Android render below. */
const IS_IOS: boolean = Platform.OS === "ios";

export type AppDialogProps = {
  visible: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional icon shown to the left of the title in the header */
  icon?: React.ReactNode;
  title?: string;
  description?: string;
  /** Primary action (top button): emerald bg, dark text */
  primaryLabel?: string;
  onPrimary?: () => void | Promise<void>;
  /** Middle action (optional): outline-style button between primary and secondary */
  tertiaryLabel?: string;
  onTertiary?: () => void | Promise<void>;
  /** Secondary action (bottom button): dark grey bg, white text */
  secondaryLabel?: string;
  onSecondary?: () => void;
  onClose?: () => void;
  /**
   * Close-only path for the header close button and backdrop tap.
   * When set, dismissal never invokes onSecondary (e.g. destructive secondary actions).
   */
  onDismiss?: () => void;
  loading?: boolean;
  /** Optional extra content between description and buttons */
  children?: React.ReactNode;
  /**
   * Scroll only the children region (header + actions stay fixed).
   * Disables Dialog swipe-to-dismiss so the list can own vertical gestures.
   */
  scrollableChildren?: boolean;
  /** Max height for the scrollable children region when `scrollableChildren` is true. */
  childrenMaxHeight?: number;
  /** Override primary button container (e.g. destructive red). */
  primaryButtonClassName?: string;
  /** Override primary label text class (e.g. text-white on red). */
  primaryLabelClassName?: string;
  /** Override secondary button container (e.g. soft destructive). */
  secondaryButtonClassName?: string;
  /** Override secondary label text class. */
  secondaryLabelClassName?: string;
  /** Disable the primary button. */
  primaryDisabled?: boolean;
  /** Override the glass backdrop intensity on iOS */
  backdropIntensity?: number;
  /** Keep a dirty iOS sheet open until its explicit close action is confirmed. */
  interactiveDismissDisabled?: boolean;
  /** Show an icon-only native close button in an iOS sheet header. */
  nativeCloseButton?: boolean;
  /** Keep dialog actions reachable while the keyboard is open. */
  revealActionsOnKeyboard?: boolean;
  /** Custom header component to replace the default icon + title row */
  customHeader?: React.ReactNode;
  /** Optional style for the icon container */
  iconContainerStyle?: any;
};

export function AppDialog({
  visible,
  onOpenChange,
  icon,
  title,
  description,
  primaryLabel,
  onPrimary,
  tertiaryLabel,
  onTertiary,
  secondaryLabel,
  onSecondary,
  onClose,
  onDismiss,
  loading = false,
  children,
  scrollableChildren = false,
  childrenMaxHeight,
  primaryButtonClassName = "bg-emerald-500",
  primaryLabelClassName = "text-slate-950",
  secondaryButtonClassName = "bg-slate-600/80 border-0",
  secondaryLabelClassName = "text-white font-semibold",
  primaryDisabled = false,
  backdropIntensity = 7,
  interactiveDismissDisabled = false,
  nativeCloseButton = false,
  revealActionsOnKeyboard = false,
  customHeader,
  iconContainerStyle,
}: AppDialogProps) {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [dialogAreaHeight, setDialogAreaHeight] = useState<number | null>(null);
  const androidKeyboardVisible = useKeyboardState((state) => state.isVisible);
  const sheetScrollRef = useRef<ScrollView>(null);
  const windowHeight = Dimensions.get("window").height;
  const resolvedChildrenMaxHeight = useMemo(() => {
    if (childrenMaxHeight != null) return childrenMaxHeight;
    // Leave room for dialog chrome (title, description, Save/Cancel, safe area).
    return Math.round(Math.min(windowHeight * 0.42, windowHeight - 320));
  }, [childrenMaxHeight, windowHeight]);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (e) => setKeyboardHeight(e.endCoordinates.height),
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardHeight(0),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      if (onDismiss) {
        onDismiss();
        return;
      }
      onClose?.();
      onOpenChange(false);
    }
  };

  const handleSecondary = async () => {
    if (loading) return;
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    if (onSecondary) {
      onSecondary();
    } else if (onClose) {
      onClose();
    } else {
      onOpenChange(false);
    }
  };

  /** Close-only: the header button, backdrop and swipe never invoke the secondary action. */
  const handleDismiss = async () => {
    if (loading) return;
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    if (onDismiss) {
      onDismiss();
      return;
    }
    onClose?.();
    onOpenChange(false);
  };

  const handlePrimary = async () => {
    if (loading || primaryDisabled || !onPrimary) return;
    try {
      const ret = onPrimary();
      if (ret != null && typeof (ret as Promise<unknown>).then === "function") {
        await ret;
      }
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // ignore
      }
    } catch {
      // Caller failed
    }
  };

  const handleTertiary = async () => {
    if (loading || !onTertiary) return;
    try {
      const ret = onTertiary();
      if (ret != null && typeof (ret as Promise<unknown>).then === "function") {
        await ret;
      }
      try {
        await Haptics.selectionAsync();
      } catch {
        // ignore
      }
    } catch {
      // Caller failed
    }
  };

  const insets = useSafeAreaInsets();
  const isKeyboardVisible = Platform.OS === "android" ? androidKeyboardVisible : keyboardHeight > 0;
  const fixedKeyboardLayout = Platform.OS === "android" && scrollableChildren &&
    revealActionsOnKeyboard && isKeyboardVisible;
  const dialogMaxHeight = Math.round(
    windowHeight -
      insets.top -
      insets.bottom -
      (isKeyboardVisible && Platform.OS !== "android"
        ? keyboardHeight
        : 32),
  );

  const nativeCloseAction = IS_IOS && nativeCloseButton ? (
    <Button
      isIconOnly
      variant="ghost"
      size="sm"
      onPress={handleDismiss}
      accessibilityLabel="Close dialog"
      className="w-11 h-11"
    >
      <X size={18} color="#e2e8f0" />
    </Button>
  ) : null;

  const headerNode = customHeader ? (
    <View style={styles.header}>
      {customHeader}
      {nativeCloseAction}
    </View>
  ) : title || icon ? (
    <View style={styles.header}>
      {icon ? <View style={[styles.iconWrap, iconContainerStyle]}>{icon}</View> : null}
      {title ? (
        <Text numberOfLines={2} style={styles.title}>
          {title}
        </Text>
      ) : null}
      {nativeCloseAction}
    </View>
  ) : null;

  const descriptionNode = description ? (
    <Text style={styles.description}>{description}</Text>
  ) : null;

  const actionsNode = loading ? (
    <View style={styles.loaderWrap}>
      <ActivityIndicator size="large" color="#10b981" />
    </View>
  ) : primaryLabel || tertiaryLabel || secondaryLabel ? (
    <View style={styles.actions}>
      {primaryLabel && (
        <Button
          variant="primary"
          size="md"
          onPress={handlePrimary}
          isDisabled={primaryDisabled || loading}
          className={`w-full h-12 ${buttonRadiusClass} ${primaryButtonClassName} ${
            primaryDisabled || loading ? "opacity-50" : ""
          }`}
        >
          <Button.Label className={`font-semibold ${primaryLabelClassName}`}>
            {primaryLabel}
          </Button.Label>
        </Button>
      )}
      {tertiaryLabel && (
        <Button
          variant="ghost"
          size="md"
          onPress={handleTertiary}
          isDisabled={loading}
          className={`w-full h-12 ${buttonRadiusClass} border border-emerald-500/40 bg-emerald-500/10 ${
            loading ? "opacity-50" : ""
          }`}
        >
          <Button.Label className="font-semibold text-emerald-300">
            {tertiaryLabel}
          </Button.Label>
        </Button>
      )}
      {secondaryLabel && (
        <Button
          variant="ghost"
          size="md"
          onPress={handleSecondary}
          className={`w-full h-12 ${buttonRadiusClass} ${secondaryButtonClassName}`}
        >
          <Button.Label className={secondaryLabelClassName}>
            {secondaryLabel}
          </Button.Label>
        </Button>
      )}
    </View>
  ) : null;

  if (IS_IOS) {
    // iOS: every dialog is a native SwiftUI bottom sheet sized to its content.
    return (
      <Host style={styles.nativeHost}>
        <BottomSheet
          isPresented={visible}
          onIsPresentedChange={(presented) => {
            if (!presented) handleOpenChange(false);
          }}
          fitToContents
        >
          <Group
            modifiers={[
              presentationDragIndicator("visible"),
              // Paint the whole sheet, including the safe area below the content.
              presentationBackground("#121621"),
              ...(interactiveDismissDisabled
                ? [interactiveDismissDisabledModifier(true)]
                : []),
            ]}
          >
            <RNHostView matchContents={{ vertical: true }}>
              {scrollableChildren ? (
                <View
                  style={[
                    styles.content,
                    styles.nativeContent,
                    styles.nativeConstrainedContent,
                    { maxHeight: dialogMaxHeight },
                  ]}
                >
                  {headerNode}
                  {descriptionNode}
                  {children ? (
                    <KeyboardCenteringScrollView
                      style={[
                        styles.nativeChildrenScroll,
                        {
                          maxHeight: Math.min(
                            resolvedChildrenMaxHeight,
                            Math.max(120, dialogMaxHeight - 240),
                          ),
                        },
                      ]}
                      showsVerticalScrollIndicator
                      bounces={false}
                    >
                      <View style={styles.extra}>{children}</View>
                    </KeyboardCenteringScrollView>
                  ) : null}
                  {actionsNode}
                </View>
              ) : (
                <ScrollView
                  ref={sheetScrollRef}
                  onLayout={() => {
                    // The height shrinks for the keyboard, which fires this again.
                    if (revealActionsOnKeyboard && isKeyboardVisible) {
                      sheetScrollRef.current?.scrollToEnd({ animated: true });
                    }
                  }}
                  style={{ backgroundColor: "#121621", maxHeight: dialogMaxHeight }}
                  keyboardShouldPersistTaps="handled"
                  bounces={false}
                >
                  {/* The sheet already adds the home indicator inset below. */}
                  <View style={[styles.content, styles.nativeContent]}>
                    {headerNode}
                    {descriptionNode}
                    {children ? <View style={styles.extra}>{children}</View> : null}
                    {actionsNode}
                  </View>
                </ScrollView>
              )}
            </RNHostView>
          </Group>
        </BottomSheet>
      </Host>
    );
  }

  return (
    <Dialog isOpen={visible} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="bg-black/65" />
        {Platform.OS === "ios" ? (
          <GlassView
            intensity={backdropIntensity}
            tint="dark"
            className="absolute inset-0"
            onTouchEnd={handleDismiss}
          />
        ) : null}
        <KeyboardControllerAvoidingView
          enabled={Platform.OS === "android" && revealActionsOnKeyboard}
          behavior="height"
          automaticOffset
          style={{ flex: 1 }}
          pointerEvents="box-none"
        >
        <KeyboardAvoidingView
          // The outer keyboard controller handles Android keyboard avoidance.
          behavior={
            Platform.OS === "ios"
              ? "padding"
              : undefined
          }
          style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
            paddingTop: insets.top + 16,
            paddingBottom:
              isKeyboardVisible && Platform.OS !== "android"
                ? keyboardHeight + 12
                : insets.bottom + 16,
            paddingHorizontal: 16,
          }}
          pointerEvents="box-none"
        >
          <View
            style={{ flex: 1, width: "100%", justifyContent: fixedKeyboardLayout ? "flex-end" : "center", minHeight: 0 }}
            pointerEvents="box-none"
            onLayout={(event) => setDialogAreaHeight(event.nativeEvent.layout.height)}
          >
          <Dialog.Content
            // Swipe-to-dismiss competes with scrolling long keyboard-aware forms.
            isSwipeable={!scrollableChildren && !revealActionsOnKeyboard}
            className="max-w-[360px] min-w-[320px] w-full rounded-sheet overflow-hidden bg-[rgba(18,22,33,0.98)] p-0"
            style={[
              styles.contentShadow,
              smoothCorners,
              // 28 = the gaps above and below the card while the keyboard is open.
              {
                maxHeight: fixedKeyboardLayout && dialogAreaHeight != null
                  ? dialogAreaHeight
                  : dialogMaxHeight - (isKeyboardVisible ? 28 : 0),
                ...(fixedKeyboardLayout && dialogAreaHeight != null
                  ? { height: dialogAreaHeight }
                  : {}),
                ...(revealActionsOnKeyboard && isKeyboardVisible && Platform.OS !== "android"
                  ? {
                      position: "absolute" as const,
                      left: 16,
                      right: 16,
                      bottom: 8,
                      height: Math.max(240, dialogMaxHeight - 28),
                    }
                  : {}),
              },
            ]}
          >
            {!loading && (
              <Dialog.Close
                variant="ghost"
                className="absolute top-4 right-4 w-10 h-10 rounded-full z-10 bg-slate-600/60 border border-slate-500/50"
                iconProps={{ size: 20, color: "#e2e8f0" }}
                onPress={handleDismiss}
              />
            )}
            {scrollableChildren ? (
              <View
                style={[
                  styles.content,
                  isKeyboardVisible && { paddingVertical: 20 },
                  fixedKeyboardLayout && { flex: 1, minHeight: 0 },
                ]}
              >
                {headerNode}
                {descriptionNode}
                {children ? (
                  <KeyboardCenteringScrollView
                    style={[
                      styles.childrenScroll,
                      {
                        maxHeight: fixedKeyboardLayout ? undefined : Math.min(
                          resolvedChildrenMaxHeight,
                          isKeyboardVisible && revealActionsOnKeyboard
                            // Reserve space for the header, description, actions,
                            // and card padding. The earlier -240 cap let the form
                            // body consume the area needed by the Save button.
                            ? Math.max(80, dialogMaxHeight - 360)
                            : resolvedChildrenMaxHeight,
                        ),
                        ...(isKeyboardVisible && revealActionsOnKeyboard
                          ? { minHeight: 0, flexShrink: 1, ...(fixedKeyboardLayout ? { flex: 1 } : {}) }
                          : {}),
                      },
                    ]}
                    contentContainerStyle={styles.childrenScrollContent}
                    showsVerticalScrollIndicator
                    bounces
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                    scrollEventThrottle={16}
                  >
                    {children}
                  </KeyboardCenteringScrollView>
                ) : null}
                {actionsNode}
              </View>
            ) : (
              <ScrollShadow
                color="#121621"
                LinearGradientComponent={LinearGradient}
                style={
                  revealActionsOnKeyboard
                    ? {
                        maxHeight: Math.max(0, dialogMaxHeight - 40),
                        flexShrink: 1,
                      }
                    : undefined
                }
              >
                <KeyboardCenteringScrollView
                  ref={sheetScrollRef}
                  style={
                    revealActionsOnKeyboard
                      ? {
                          maxHeight: Math.max(0, dialogMaxHeight - 40),
                          flexGrow: 0,
                          flexShrink: 1,
                        }
                      : undefined
                  }
                  onLayout={() => {
                    if (Platform.OS === "ios" && revealActionsOnKeyboard && isKeyboardVisible) {
                      requestAnimationFrame(() => {
                        sheetScrollRef.current?.scrollToEnd({ animated: true });
                      });
                    }
                  }}
                  onContentSizeChange={() => {
                    if (Platform.OS === "ios" && revealActionsOnKeyboard && isKeyboardVisible) {
                      requestAnimationFrame(() => {
                        sheetScrollRef.current?.scrollToEnd({ animated: true });
                      });
                    }
                  }}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                >
                  <View
                    style={[styles.content, isKeyboardVisible && { paddingVertical: 20 }]}
                  >
                    {headerNode}
                    {descriptionNode}
                    {children ? <View style={styles.extra}>{children}</View> : null}
                    {actionsNode}
                  </View>
                </KeyboardCenteringScrollView>
              </ScrollShadow>
            )}
          </Dialog.Content>
          </View>
        </KeyboardAvoidingView>
        </KeyboardControllerAvoidingView>
      </Dialog.Portal>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  nativeHost: {
    position: "absolute",
    width: 0,
    height: 0,
  },
  contentShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOpacity: 0.4,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 12 },
      },
      android: { elevation: 18 },
    }),
  },
  content: {
    padding: 24,
    paddingTop: 28,
  },
  nativeContent: {
    paddingBottom: 0,
  },
  nativeChildrenScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  nativeConstrainedContent: {
    backgroundColor: "#121621",
    flexGrow: 0,
  },
  keyboardActionLayout: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  keyboardActionBody: {
    flex: 1,
    minHeight: 0,
  },
  keyboardActionBodyContent: {
    paddingTop: 20,
    paddingBottom: 104,
  },
  keyboardActionFooter: {
    position: "absolute",
    left: 24,
    right: 24,
    bottom: 16,
    zIndex: 20,
    backgroundColor: "#121621",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  title: {
    fontSize: 20,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
    flex: 1,
    textAlign: "left",
  },
  description: {
    fontSize: 15,
    fontFamily: "Figtree-Regular",
    color: "#94a3b8",
    lineHeight: 22,
    marginBottom: 20,
    textAlign: "left",
    paddingRight: 8,
  },
  extra: {
    marginBottom: 16,
  },
  childrenScroll: {
    marginBottom: 16,
    flexGrow: 0,
    flexShrink: 0,
  },
  childrenScrollContent: {
    gap: 8,
    paddingBottom: 8,
    flexGrow: 0,
  },
  actions: {
    gap: 12,
  },
  loaderWrap: {
    paddingVertical: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
