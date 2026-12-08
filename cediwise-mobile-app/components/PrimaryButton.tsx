import { buttonRadiusClass, smoothCorners } from '@/constants/radius';
import { ButtonText, normalizeButtonContent } from '@/components/ButtonText';
import { Button } from '@/components/PlatformButton';
import { DESIGN_TOKENS } from '@/constants/designTokens';
import * as Haptics from 'expo-haptics';
import { ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';

type Props = {
  children: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  className?: string;
  style?: object;
  /** Spinner color when `loading` is true (default matches emerald primary). */
  activityIndicatorColor?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: 'button' | 'link' | 'none';
};

const primaryClass =
  `h-auto min-h-[48px] py-3${buttonRadiusClass} items-center justify-center flex-row gap-2 bg-emerald-500 focus:bg-emerald-600`;
const disabledClass = 'bg-slate-600/80 opacity-80';

export function PrimaryButton({
  children,
  loading,
  disabled,
  onPress,
  className,
  style,
  activityIndicatorColor = '#020617',
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
}: Props) {
  const handlePress = async () => {
    if (disabled || loading) return;
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore haptics failure
    }
    onPress?.();
  };

  return (
    <Button
      isDisabled={disabled || loading}
      onPress={handlePress}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityRole={accessibilityRole}
      className={
        disabled || loading
          ? `${primaryClass} ${disabledClass} ${className ?? ''}`
          : `${primaryClass} ${className ?? ''}`
      }
      style={[
        smoothCorners,
        {
          minHeight: Math.max(
            DESIGN_TOKENS.controls.buttonHeight,
            DESIGN_TOKENS.controls.minimumTouchTarget,
          ),
        },
        style,
        { borderRadius: 9999 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={activityIndicatorColor} />
      ) : typeof children === 'string' ? (
        <ButtonText className="text-slate-900 text-base">
          {children}
        </ButtonText>
      ) : (
        <>{normalizeButtonContent(children)}</>
      )}
    </Button>
  );
}
