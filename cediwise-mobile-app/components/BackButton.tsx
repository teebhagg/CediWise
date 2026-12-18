import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { Platform, StyleSheet, Text } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";

import { IOSHeaderButton } from '@/components/header/IOSHeaderButton';
import type { HeaderButtonSpec } from '@/components/header/headerTypes';

const PRIMARY_COLOR = '#10b981'; // emerald-500
const CHEVRON_SIZE = 22;

/**
 * iOS action button shell. Back controls use the native chevron-only treatment.
 */
export const IOS_HEADER_BUTTON_STYLE = {
  width: 44,
  height: 44,
  borderRadius: 22,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  backgroundColor: 'rgba(255, 255, 255, 0.12)',
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: 'rgba(255, 255, 255, 0.18)',
};

export const IOS_HEADER_TINT = '#F8FAFC';

type BackButtonProps = {
  /** Label next to the chevron on Android. Default: "Back" */
  label?: string;
  /** Custom onPress; default is router.back() */
  onPress?: () => void;
  /** Optional route-specific destination action to pair with this back control. */
  morphId?: string;
  /** Optional container className (Android only) */
  className?: string;
};

export function createBackButtonSpec({
  label = 'Back',
  onPress,
  morphId,
  fallback,
}: BackButtonProps & { fallback: () => void }): HeaderButtonSpec {
  return {
    id: 'navigation-back',
    morphId: morphId ?? 'navigation-leading-back',
    accessibilityLabel: label === 'Back' ? 'Go back' : `${label}, go back`,
    // Native iOS navigation and its SwiftUI fallback show the chevron alone.
    label: undefined,
    systemImage: 'chevron.backward',
    variant: 'secondary',
    iosBackChevron: true,
    nativeBackButton: onPress == null,
    haptic: 'light',
    onPress: onPress ?? fallback,
  };
}

export function BackButton({ label = 'Back', onPress, className, morphId }: BackButtonProps) {
  const router = useRouter();

  if (Platform.OS === 'ios') {
    return <IOSHeaderButton button={createBackButtonSpec({ label, onPress, morphId, fallback: () => router.back() })} standalone />;
  }

  const handlePress = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // ignore
    }
    if (onPress) onPress();
    else router.back();
  };

  const a11yLabel = label === 'Back' ? 'Go back' : `${label}, go back`;

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
      className={
        className ??
        'flex flex-row items-center gap-2 rounded-full'
      }
      style={({ pressed }) => [
        styles.androidGhost,
        { opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <ChevronLeft size={CHEVRON_SIZE} color={PRIMARY_COLOR} />
      <Text className="text-emerald-500 text-base font-medium">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  androidGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 40,
    paddingRight: 8,
    borderRadius: 20,
  },
});
