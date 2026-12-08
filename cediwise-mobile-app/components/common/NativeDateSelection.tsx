import DateTimePicker from '@react-native-community/datetimepicker';
import React from 'react';
import { StyleSheet, View } from 'react-native';

type NativeDateSelectionProps = {
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  mode?: 'date' | 'time';
  onBeforeOpen?: () => void;
  onPickerDismiss?: () => void;
};

/** Fallback for platforms without an iOS or Android-specific implementation. */
export function NativeDateSelection({
  value, onChange, minimumDate, maximumDate, mode = 'date', onPickerDismiss,
}: NativeDateSelectionProps) {
  return (
    <View style={styles.container}>
      <DateTimePicker
        value={value}
        mode={mode}
        display="default"
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        onChange={(event, date) => {
          if (event.type === 'set' && date) onChange(date);
          onPickerDismiss?.();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ container: { width: '100%', alignItems: 'center', paddingVertical: 4 } });
