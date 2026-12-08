import { DatePicker, Host, Popover, RNHostView } from '@expo/ui/swift-ui';
import {
  datePickerStyle,
  frame,
} from '@expo/ui/swift-ui/modifiers';
import React, { useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { Button as HeroNativeButton } from '@/components/PlatformButton';

type PickerMode = 'date' | 'time';
interface NativeDateSelectionProps {
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  mode?: PickerMode;
  /** Android-only lifecycle hooks accepted by this shared platform API. */
  onBeforeOpen?: () => void;
  onPickerDismiss?: () => void;
}

const POPOVER_WIDTH = 340;
const POPOVER_HEIGHT = 380;
const formatValue = (value: Date, mode: PickerMode) =>
  mode === 'time'
    ? value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : value.toLocaleDateString(undefined, {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      });

/** iOS uses SwiftUI's native calendar/time picker inside an adaptive popover. */
export const NativeDateSelection: React.FC<NativeDateSelectionProps> = ({
  value, onChange, minimumDate, maximumDate, mode = 'date',
}) => {
  const [open, setOpen] = useState(false);
  const { width: windowWidth } = useWindowDimensions();
  const popoverWidth = Math.max(240, Math.min(POPOVER_WIDTH, windowWidth - 32));
  const label = formatValue(value, mode);

  return (
    <View style={styles.container}>
      <Host matchContents>
        <Popover isPresented={open} onIsPresentedChange={setOpen} attachmentAnchor="center">
          <Popover.Trigger>
            <RNHostView matchContents>
              <HeroNativeButton
                variant="outline"
                onPress={() => setOpen(true)}
                accessibilityLabel={`${label}. Change ${mode}`}
                className="min-h-14 w-full rounded-2xl border border-slate-700 bg-slate-900 px-3"
              >
                <View style={styles.triggerContent}>
                  <SymbolView name="calendar" size={20} tintColor="#34D399" />
                  <Text numberOfLines={1} style={styles.valueLabel}>{label}</Text>
                  <Text style={styles.changeLabel}>Change</Text>
                </View>
              </HeroNativeButton>
            </RNHostView>
          </Popover.Trigger>
          <Popover.Content>
            <DatePicker
              title={`Select ${mode}`}
              selection={value}
              range={{ start: minimumDate, end: maximumDate }}
              displayedComponents={mode === 'time' ? ['hourAndMinute'] : ['date']}
              onDateChange={onChange}
              modifiers={[
                datePickerStyle(mode === 'time' ? 'wheel' : 'graphical'),
                frame({ width: popoverWidth, height: POPOVER_HEIGHT }),
              ]}
            />
          </Popover.Content>
        </Popover>
      </Host>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  triggerContent: { minHeight: 56, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12 },
  valueLabel: { color: '#F1F5F9', flex: 1, fontSize: 16, fontWeight: '500' },
  changeLabel: { color: '#34D399', fontSize: 14, fontWeight: '500' },
});
