import {
  Bell,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ChartLine,
  ChartPie,
  Check,
  ChevronLeft,
  CircleHelp,
  CircleUserRound,
  ClipboardPaste,
  Clock3,
  Ellipsis,
  FileText,
  Inbox,
  Landmark,
  MessageCircle,
  Plus,
  RefreshCw,
  ScanLine,
  Settings,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react-native";
import * as Haptics from "expo-haptics";
import type { ReactElement } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/PlatformButton";
import { ButtonText } from "@/components/ButtonText";
import { DESIGN_TOKENS } from "@/constants/designTokens";
import type { HeaderButtonSpec } from "./headerTypes";
import {
  ANDROID_HEADER_BUTTON_BG,
  ANDROID_HEADER_BUTTON_BORDER,
} from "./androidHeaderStyle";

const ICONS: Record<string, LucideIcon> = {
  "chevron.left": ChevronLeft,
  "xmark": X,
  "bell": Bell,
  "bell.badge": Bell,
  "person.crop.circle": CircleUserRound,
  "gearshape": Settings,
  "tray.full": Inbox,
  "line.3.horizontal.decrease": SlidersHorizontal,
  "calendar": CalendarDays,
  "book.closed": BookOpen,
  "trash": Trash2,
  "checkmark": Check,
  "bubble.left": MessageCircle,
  "banknote": Landmark,
  "doc.text": FileText,
  "chart.xyaxis.line": ChartLine,
  "chart.bar": ChartColumn,
  "chart.bar.fill": ChartColumn,
  "chart.pie": ChartPie,
  "chart.pie.fill": ChartPie,
  "clock": Clock3,
  "ellipsis": Ellipsis,
  "questionmark.circle": CircleHelp,
  "plus": Plus,
  "doc.on.clipboard": ClipboardPaste,
  "viewfinder": ScanLine,
  "square.and.arrow.up": Share2,
  "iphone": Smartphone,
  "arrow.triangle.2.circlepath": RefreshCw,
  "exclamationmark.triangle": TriangleAlert,
};

const ANDROID_HEADER_GREEN = "#34D399";

function getButtonWidth(button: HeaderButtonSpec): number {
  if (!button.label) return 44;
  if (button.width) return Math.max(80, button.width);
  return Math.max(84, Math.min(164, button.label.length * 8 + (button.systemImage ? 42 : 24)));
}

async function performHaptic(button: HeaderButtonSpec) {
  if (!button.haptic) return;
  try {
    if (button.haptic === "success") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      await Haptics.impactAsync(
        button.haptic === "medium"
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light,
      );
    }
  } catch {
    // Haptics are optional; the action remains available.
  }
}

function NativeIcon({ button, color }: { button: HeaderButtonSpec; color: string }): ReactElement {
  const Icon = ICONS[button.systemImage ?? ""] ?? Ellipsis;
  return (
    <View pointerEvents="none" style={styles.iconFrame}>
      <Icon size={20} color={color} strokeWidth={2.1} />
    </View>
  );
}

/** Android route-header actions use HeroNative while retaining the Android color and size tokens. */
export function AndroidNativeHeaderButton({ button }: { button: HeaderButtonSpec }) {
  if (Platform.OS !== "android") return null;

  const variant = button.variant ?? "secondary";
  const width = getButtonWidth(button);
  const iconColor = variant === "primary"
    ? "#052E2B"
    : variant === "destructive"
      ? "#FDA4AF"
      : ANDROID_HEADER_GREEN;
  const backgroundColor = variant === "primary"
    ? "#10B981"
    : variant === "destructive"
      ? "#46222B"
      : ANDROID_HEADER_BUTTON_BG;
  const borderColor = variant === "primary"
    ? "rgba(34,197,94,0.8)"
    : variant === "destructive"
      ? "rgba(253,164,175,0.35)"
      : ANDROID_HEADER_BUTTON_BORDER;
  const onPress = () => {
    void performHaptic(button);
    button.onPress();
  };

  const badge = Number(button.badge) > 99 ? "99+" : button.badge;
  const showBadge = badge != null && badge !== 0 && badge !== "";

  const control = (
    <Button
      variant="ghost"
      isIconOnly={!button.label}
      isDisabled={button.disabled}
      accessibilityRole="button"
      accessibilityLabel={button.accessibilityLabel}
      onPress={onPress}
      className={`flex-row items-center justify-center ${button.label ? "gap-1.5 rounded-full" : "rounded-full"}`}
      style={{
        width,
        height: 44,
        minHeight: 44,
        paddingHorizontal: button.label ? 10 : 0,
        borderRadius: 22,
        backgroundColor,
        borderWidth: variant === "secondary" ? StyleSheet.hairlineWidth : 0,
        borderColor,
      }}
    >
      {button.systemImage ? <NativeIcon button={button} color={iconColor} /> : null}
      {button.label ? (
        <ButtonText
          numberOfLines={1}
          style={{
            color: variant === "primary" ? "#052E2B" : variant === "destructive" ? "#FDA4AF" : "#E2E8F0",
            fontSize: 14,
            fontWeight: DESIGN_TOKENS.typography.buttonLabel.fontWeight,
            fontFamily: DESIGN_TOKENS.typography.buttonLabel.fontFamily,
          }}
        >
          {button.label}
        </ButtonText>
      ) : null}
    </Button>
  );

  if (!showBadge) return control;

  return (
    <View style={styles.badgeWrap} collapsable={false}>
      {control}
      <View pointerEvents="none" style={styles.badge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text maxFontSizeMultiplier={1} style={styles.badgeText}>{badge}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badgeWrap: { position: "relative", overflow: "visible" },
  badge: {
    position: "absolute",
    top: -2,
    right: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#000000",
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  iconFrame: {
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
