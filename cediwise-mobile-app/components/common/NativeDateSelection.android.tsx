import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { CalendarDays } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/PlatformPressable';

type PickerMode = 'date' | 'time';
interface NativeDateSelectionProps {
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  mode?: PickerMode;
  onBeforeOpen?: () => void;
  onPickerDismiss?: () => void;
}

const formatValue = (value: Date, mode: PickerMode) =>
  mode === 'time'
    ? value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : value.toLocaleDateString(undefined, {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      });

/** Keep Android's native calendar dialog out of the parent scroll/modal tree. */
export const NativeDateSelection: React.FC<NativeDateSelectionProps> = ({
  value, onChange, minimumDate, maximumDate, mode = 'date', onBeforeOpen, onPickerDismiss,
}) => {
  const openSystemPicker = () => {
    DateTimePickerAndroid.open({
      value,
      mode,
      display: mode === 'time' ? 'clock' : 'calendar',
      is24Hour: false,
      minimumDate,
      maximumDate,
      onChange: (event, selectedDate) => {
        if (event.type === 'set' && selectedDate) onChange(selectedDate);
        onPickerDismiss?.();
      },
    });
  };

  const openPicker = () => {
    if (!onBeforeOpen) {
      openSystemPicker();
      return;
    }

    onBeforeOpen();
    setTimeout(openSystemPicker, 300);
  };

  return (
    <View style={styles.container}>
      <Pressable
        onPress={openPicker}
        accessibilityRole="button"
        accessibilityLabel={`${formatValue(value, mode)}. Change ${mode}`}
        style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}
      >
        <CalendarDays size={20} color="#34D399" />
        <Text style={styles.value}>{formatValue(value, mode)}</Text>
        <Text style={styles.action}>Change</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  field: {
    width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56,
    paddingHorizontal: 16, marginTop: 8, borderRadius: 16, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#334155', backgroundColor: 'rgba(15, 23, 42, 0.4)',
  },
  fieldPressed: { opacity: 0.7 },
  value: { flex: 1, color: '#F1F5F9', fontSize: 16, fontFamily: 'Figtree-Medium' },
  action: { color: '#34D399', fontSize: 14, fontFamily: 'Figtree-Medium' },
});
