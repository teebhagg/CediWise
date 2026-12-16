import { Button as HeroNativeButton } from '@/components/PlatformButton';
import { Button, Host, Popover, RNHostView, VStack } from '@expo/ui/swift-ui';
import { SymbolView } from 'expo-symbols';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { PaymentMethodSelectProps } from './PaymentMethodSelect';

/** iOS: same outline pill as the date control; the menu is a native SwiftUI popover. */
export function PaymentMethodSelect({
  accessibilityLabel, value, placeholder, options, onSelect,
}: PaymentMethodSelectProps) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(0);
  const label = options.find((option) => option.id === value)?.label ?? placeholder;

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
                accessibilityLabel={`${accessibilityLabel}, ${label}. Change`}
                className="min-h-14 w-full rounded-2xl border border-slate-700 bg-slate-900 px-3"
              >
                <View style={[styles.triggerContent, width ? { width: width - 24 } : null]}>
                  <SymbolView name="creditcard" size={20} tintColor="#34D399" />
                  <Text numberOfLines={1} style={styles.valueLabel}>{label}</Text>
                  <Text style={styles.changeLabel}>Change</Text>
                </View>
              </HeroNativeButton>
              </View>
            </RNHostView>
          </Popover.Trigger>
          <Popover.Content>
            <VStack>
              {options.map((option) => (
                <Button
                  key={option.id}
                  label={option.label}
                  onPress={() => {
                    onSelect(option.id);
                    setOpen(false);
                  }}
                />
              ))}
            </VStack>
          </Popover.Content>
        </Popover>
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', paddingVertical: 4 },
  host: { width: '100%' },
  triggerContent: { minHeight: 56, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12 },
  valueLabel: { color: '#F1F5F9', flexGrow: 1, flexShrink: 1, minWidth: 0, fontSize: 16, fontWeight: '500' },
  changeLabel: { color: '#34D399', fontSize: 14, fontWeight: '500' },
});
