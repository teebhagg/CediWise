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
  const [width, setWidth] = useState(0);
  const { width: windowWidth } = useWindowDimensions();
  const popoverWidth = Math.max(240, Math.min(POPOVER_WIDTH, windowWidth - 32));
  const label = formatValue(value, mode);

  return (
    <View style={styles.container} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Host style={width ? { width, height: 56 } : styles.host}>
        <Popover isPresented={open} onIsPresentedChange={setOpen} attachmentAnchor="center">
          <Popover.Trigger>
            <RNHostView matchContents>
              {/* The hosted view takes its size from this child, so the width is set here. */}
              <View style={{ width: width || undefined, height: 56 }}>
              <HeroNativeButton
                variant="outline"
                onPress={() => setOpen(true)}
                accessibilityLabel={`${label}. Change ${mode}`}
                className="min-h-14 w-full rounded-2xl border border-slate-700 bg-slate-900 px-3"
              >
                <View style={[styles.triggerContent, width ? { width: width - 24 } : null]}>
                  <SymbolView name="calendar" size={20} tintColor="#34D399" />
                  <Text numberOfLines={1} style={styles.valueLabel}>{label}</Text>
                  <Text style={styles.changeLabel}>Change</Text>
                </View>
              </HeroNativeButton>
              </View>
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
  container: { width: '100%', paddingVertical: 4 },
  host: { width: '100%' },
  triggerContent: { minHeight: 56, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12 },
  valueLabel: { color: '#F1F5F9', flexGrow: 1, flexShrink: 1, minWidth: 0, fontSize: 16, fontWeight: '500' },
  changeLabel: { color: '#34D399', fontSize: 14, fontWeight: '500' },
});
