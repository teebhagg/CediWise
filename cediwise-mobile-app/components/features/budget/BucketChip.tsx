import { memo } from 'react';
import { Pressable } from "@/components/PlatformPressable";
import { ButtonText } from '@/components/ButtonText';
import { NativeFilterChip } from '@/components/common/NativeFilterChip';
import { Platform } from 'react-native';

interface BucketChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
}

function BucketChipInner({ label, active, onPress }: BucketChipProps) {
  if (Platform.OS === 'ios') {
    return <NativeFilterChip label={label} selected={active} onPress={onPress} />;
  }
  return (
    <Pressable
      onPress={onPress}
      className={`min-h-[44px] px-3 py-2.5 justify-center rounded-full border ${active ? 'bg-white/90 border-white/35' : 'bg-slate-400/20 border-slate-400/25'
        }`}
    >
      <ButtonText
        className={
          active ? 'text-slate-900 text-[13px]' : 'text-slate-300 text-[13px]'
        }
      >
        {label}
      </ButtonText>
    </Pressable>
  );
}

export const BucketChip = memo(BucketChipInner);
