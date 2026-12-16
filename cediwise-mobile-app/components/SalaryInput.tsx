import { Pencil, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Text, TextInput, TextInputProps, View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { formatCurrency } from '../utils/formatCurrency';
import { normalizeSalaryInput } from '../utils/normalizeSalaryInput';
import { Card } from './Card';

const formatDisplayValue = (text?: string) => {
    const numeric = normalizeSalaryInput(text ?? '');
    return numeric ? formatCurrency(numeric) : '';
};

const AnimatedText = Animated.createAnimatedComponent(Text);
const AnimatedView = Animated.createAnimatedComponent(View);

type SalaryInputProps = TextInputProps & {
    label?: string;
    preserveRawText?: boolean;
};

export function SalaryInput({ label = 'Monthly Salary', value, onChangeText, onFocus, onBlur, preserveRawText = false, ...rest }: SalaryInputProps) {
    const focusAnim = useSharedValue(0);
    const scaleAnim = useSharedValue(1);
    const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
    const [editingValue, setEditingValue] = useState<string | null>(null);
    const displayValue = editingValue ?? (preserveRawText ? value ?? '' : formatDisplayValue(value));

    const handleFocus = (e: any) => {
        focusAnim.value = withTiming(1, { duration: 300 });
        scaleAnim.value = withTiming(1.02, { duration: 300 });
        onFocus?.(e);
        setEditingValue(preserveRawText ? value ?? '' : normalizeSalaryInput(value ?? ''));
    };

    const handleBlur = (e: any) => {
        focusAnim.value = withTiming(0, { duration: 300 });
        scaleAnim.value = withTiming(1, { duration: 300 });
        onBlur?.(e);
        setEditingValue(null);
    };

    const cardAnimatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scaleAnim.value }],
    }));

    return (
        <AnimatedView style={[cardAnimatedStyle]} className="w-full">
            <Card
                blurred={true}
                className="relative pt-10"
            >
                <AnimatedText className="absolute top-3 left-5 text-slate-400 text-sm z-10">
                    {label}
                </AnimatedText>
                <View className="flex-row items-center">
                    <Text className="text-slate-200 text-lg mr-1">₵</Text>
                    <TextInput
                        ref={inputRef}
                        accessibilityLabel={label}
                        accessibilityHint="Enter amount in Ghana cedis"
                        value={displayValue}
                        onChangeText={(text) => {
                            const normalized = normalizeSalaryInput(text, preserveRawText);
                            setEditingValue(normalized);
                            onChangeText?.(normalized);
                        }}
                        onFocus={handleFocus}
                        onBlur={handleBlur}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        returnKeyType="done"
                        placeholderTextColor="rgba(229,231,235,0.3)"
                        className="flex-1 text-slate-200 text-xl p-0 mb-1.5"
                        {...rest}
                    />
                    <Pressable
                        onPress={() => {
                            if (value && value.length > 0) {
                                onChangeText?.('');
                                setEditingValue('');
                                inputRef.current?.focus();
                            } else {
                                inputRef.current?.focus();
                            }
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={value && value.length > 0 ? 'Clear amount' : 'Edit amount'}
                        className="w-10 h-10 rounded-sm justify-center items-center ml-3 bg-slate-400/15"
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        {value && value.length > 0 ? (
                            <X color="#E5E7EB" size={18} />
                        ) : (
                            <Pencil color="#CBD5F5" size={18} />
                        )}
                    </Pressable>
                </View>
            </Card>
        </AnimatedView>
    );
}

