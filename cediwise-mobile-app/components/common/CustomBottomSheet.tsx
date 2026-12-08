import { BottomSheet as ExpoNativeBottomSheet, BottomSheetScrollView } from "@expo/ui/community/bottom-sheet";
import { BottomSheet as SwiftUIBottomSheet, Group, Host, RNHostView } from "@expo/ui/swift-ui";
import {
  ignoreSafeArea,
  interactiveDismissDisabled as interactiveDismissDisabledModifier,
  presentationBackground,
  presentationDetents,
  presentationDragIndicator,
} from "@expo/ui/swift-ui/modifiers";
import { AndroidNativeHeaderButton } from "@/components/header/AndroidNativeHeaderButton";
import { IOSHeaderButton } from "@/components/header/IOSHeaderButton";
import { useKeyboardOverlap } from "@/hooks/useKeyboardOverlap";
import { cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SHEET_BACKGROUND = "#121621";
const ANDROID_LARGE_SHEET_SNAP_POINTS = ["90%"];
const ANDROID_DEFAULT_SHEET_SNAP_POINTS = ["50%", "90%"];

export type CustomBottomSheetProps = {
  title: string;
  /** Optional icon shown before the title. */
  titleIcon?: ReactNode;
  description?: string;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerComponent?: ReactNode;
  closeAccessibilityLabel?: string;
  /** Initial native presentation size; defaults to the platform's medium detent. */
  initialDetent?: "medium" | "large";
  /** Set false when children already own their scroll container. */
  scrollable?: boolean;
  /**
   * iOS only. Present with React Native's page sheet instead of the SwiftUI
   * sheet. Use it for forms: after a text field has been focused inside the
   * SwiftUI sheet, taps stop reaching React Native views.
   */
  iosFormSheet?: boolean;
  /** Prevent interactive dismissal while the sheet contains unsaved user input. */
  interactiveDismissDisabled?: boolean;
  children: ReactNode;
};

function useSheetOpenState(
  controlledIsOpen: boolean | undefined,
  onOpenChange?: (open: boolean) => void,
) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const isControlled = controlledIsOpen !== undefined;
  const isOpen = isControlled ? controlledIsOpen : internalIsOpen;
  const setOpen = (open: boolean) => {
    if (!isControlled) setInternalIsOpen(open);
    onOpenChange?.(open);
  };
  return { isOpen, setOpen };
}

function renderTrigger(triggerComponent: ReactNode, setOpen: (open: boolean) => void) {
  if (!triggerComponent || !isValidElement(triggerComponent)) return triggerComponent;
  return cloneElement(triggerComponent as ReactElement<any>, {
    onPress: (event: unknown) => {
      setOpen(true);
      (triggerComponent.props as any).onPress?.(event);
    },
  });
}

/** Android: Expo UI's Compose-backed Material 3 modal sheet with an RN content bridge. */
function AndroidCustomBottomSheet({
  title,
  titleIcon,
  description,
  isOpen: controlledIsOpen,
  onOpenChange,
  triggerComponent,
  closeAccessibilityLabel = "Close",
  initialDetent = "medium",
  scrollable = true,
  interactiveDismissDisabled = false,
  children,
}: CustomBottomSheetProps) {
  const { isOpen, setOpen } = useSheetOpenState(controlledIsOpen, onOpenChange);
  const snapPoints = initialDetent === "large"
    ? ANDROID_LARGE_SHEET_SNAP_POINTS
    : ANDROID_DEFAULT_SHEET_SNAP_POINTS;

  return (
    <>
      {renderTrigger(triggerComponent, setOpen)}
      <ExpoNativeBottomSheet
        index={isOpen ? 0 : -1}
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        enablePanDownToClose={!interactiveDismissDisabled}
        onDismiss={() => setOpen(false)}
        backgroundStyle={{ backgroundColor: "#121621" }}
      >
        <View style={styles.androidSheet}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={styles.titleLine}>
                {titleIcon}
                <Text style={styles.titleText}>{title}</Text>
              </View>
              {description ? <Text style={styles.descriptionText}>{description}</Text> : null}
            </View>
            <AndroidNativeHeaderButton
              button={{
                id: "sheet-close",
                accessibilityLabel: closeAccessibilityLabel,
                systemImage: "xmark",
                role: "close",
                onPress: () => setOpen(false),
              }}
            />
          </View>
          <View style={styles.divider} />
          {scrollable ? (
            <BottomSheetScrollView
              style={styles.androidScroll}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {children}
            </BottomSheetScrollView>
          ) : (
            <View style={styles.nativeContent}>{children}</View>
          )}
        </View>
      </ExpoNativeBottomSheet>
    </>
  );
}

/** iOS: native SwiftUI bottom sheet (medium/large detents, system drag and dismiss). */
function IOSCustomBottomSheet({
  title,
  titleIcon,
  description,
  isOpen: controlledIsOpen,
  onOpenChange,
  triggerComponent,
  closeAccessibilityLabel = "Close",
  initialDetent = "medium",
  scrollable = true,
  interactiveDismissDisabled = false,
  iosFormSheet = false,
  children,
}: CustomBottomSheetProps) {
  const insets = useSafeAreaInsets();
  const keyboardOverlap = useKeyboardOverlap();
  const { isOpen, setOpen } = useSheetOpenState(controlledIsOpen, onOpenChange);
  const anchor =
    triggerComponent && isValidElement(triggerComponent) ? (
      <RNHostView matchContents>{renderTrigger(triggerComponent, setOpen) as ReactElement}</RNHostView>
    ) : undefined;

  const header = (
    <View style={[styles.header, styles.iosHeader]}>
      <View style={styles.titleRow}>
        <View style={styles.titleLine}>
          {titleIcon}
          <Text style={styles.titleText}>{title}</Text>
        </View>
        {description ? <Text style={styles.descriptionText}>{description}</Text> : null}
      </View>
      <IOSHeaderButton
        standalone
        button={{
          id: "sheet-close",
          accessibilityLabel: closeAccessibilityLabel,
          systemImage: "xmark",
          role: "close",
          onPress: () => setOpen(false),
        }}
      />
    </View>
  );

  const content = scrollable ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: Math.max(insets.bottom, 16) + 16 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={styles.nativeContent}>{children}</View>
  );

  const body = (
    <View
      style={[
        styles.iosSheet,
        !scrollable && { paddingBottom: Math.max(insets.bottom, 16) },
      ]}
    >
      {header}
      {content}
    </View>
  );

  if (iosFormSheet) {
    return (
      <>
        {renderTrigger(triggerComponent, setOpen)}
        <Modal
          visible={isOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          allowSwipeDismissal={!interactiveDismissDisabled}
          onRequestClose={() => setOpen(false)}
        >
          <View style={[styles.formSheetAvoider, { paddingBottom: keyboardOverlap }]}>
            {/* The keyboard already covers the home indicator area. */}
            {keyboardOverlap > 0 && !scrollable
              ? cloneElement(body, { style: [styles.iosSheet, { paddingBottom: 12 }] })
              : body}
          </View>
        </Modal>
      </>
    );
  }

  return (
    <Host matchContents>
      <SwiftUIBottomSheet isPresented={isOpen} onIsPresentedChange={setOpen} anchor={anchor}>
        <Group
          modifiers={[
            presentationDetents(
              initialDetent === "large" ? ["large"] : ["medium", "large"],
            ),
            presentationDragIndicator("visible"),
            // One colour to the very edge, with content running under the home indicator.
            presentationBackground(SHEET_BACKGROUND),
            ignoreSafeArea({ regions: "container", edges: "bottom" }),
            ...(interactiveDismissDisabled
              ? [interactiveDismissDisabledModifier(true)]
              : []),
          ]}
        >
          <RNHostView>{body}</RNHostView>
        </Group>
      </SwiftUIBottomSheet>
    </Host>
  );
}

/** Native Expo UI sheet on both iOS (SwiftUI) and Android (Jetpack Compose). */
export function CustomBottomSheet(props: CustomBottomSheetProps) {
  return Platform.OS === "ios" ? (
    <IOSCustomBottomSheet {...props} />
  ) : (
    <AndroidCustomBottomSheet {...props} />
  );
}

const styles = StyleSheet.create({
  androidSheet: {
    flexGrow: 1,
    height: 0,
    width: "100%",
    backgroundColor: "#121621",
  },
  formSheetAvoider: {
    flex: 1,
    backgroundColor: SHEET_BACKGROUND,
  },
  iosSheet: {
    flex: 1,
    backgroundColor: SHEET_BACKGROUND,
    paddingTop: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    width: "100%",
    paddingTop: 12,
    paddingBottom: 16,
  },
  iosHeader: {
    alignItems: "flex-start",
    paddingTop: 0,
  },
  titleRow: {
    flex: 1,
    paddingRight: 16,
  },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  titleText: {
    flexShrink: 1,
    fontSize: 22,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
  },
  descriptionText: {
    fontSize: 14,
    fontFamily: "Figtree-Regular",
    color: "#94a3b8",
    marginTop: 4,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(148,163,184,0.2)",
  },
  androidScroll: {
    flex: 1,
  },
  nativeContent: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 25,
    flexGrow: 1,
  },
});
