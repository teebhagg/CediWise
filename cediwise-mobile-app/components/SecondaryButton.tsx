import * as Haptics from 'expo-haptics';
import { ButtonText, normalizeButtonContent } from '@/components/ButtonText';
import { Button } from '@/components/PlatformButton';
import { DESIGN_TOKENS } from '@/constants/designTokens';
import { ReactNode } from 'react';

type Props = {
  children: ReactNode;
  disabled?: boolean;
  onPress?: () => void;
  className?: string;
  style?: object;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: 'button' | 'link' | 'none';
};

const baseClass =
  'min-h-[48px] rounded-full items-center justify-center flex-row gap-2 border bg-slate-400/10 border-slate-400/25';
const disabledClass = 'bg-slate-600/55 border-slate-400/25 opacity-80';

export function SecondaryButton({
  children,
  disabled,
  onPress,
  className,
  style,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
}: Props) {
  const handlePress = async () => {
    if (disabled) return;
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    onPress?.();
  };

  return (
    <Button
      variant="outline"
      isDisabled={disabled}
      onPress={handlePress}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityRole={accessibilityRole}
      className={
        disabled ? `${baseClass} ${disabledClass} ${className ?? ''}` : `${baseClass} ${className ?? ''}`
      }
      style={[
        { minHeight: DESIGN_TOKENS.controls.buttonHeight },
        style,
        { borderRadius: 9999 },
      ]}
    >
      {typeof children === 'string' ? (
        <ButtonText className="text-slate-200 text-base">
          {children}
        </ButtonText>
      ) : (
        normalizeButtonContent(children)
      )}
    </Button>
  );
}
