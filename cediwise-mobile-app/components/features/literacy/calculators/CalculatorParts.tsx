import { AppTextField } from "@/components/AppTextField";
import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { StandardHeader } from "@/components/CediWiseHeader";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { Pressable } from "@/components/PlatformPressable";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { useRef, type ReactNode } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const AMOUNT_ERROR = "Enter an amount like 1500 or 1500.50.";

/** An error line is shorter than this, so it does not count as an answer. */
const ANSWER_MIN_HEIGHT = 80;

/** The error to show for something typed that could not be read. Nothing typed is not an error. */
export const errorFor = (typed: string, value: number | null, message: string) =>
  typed.trim() !== "" && value === null ? message : undefined;

/** Every lesson calculator: what it does, the fields, the answer, then what it leaves out. */
export function CalculatorScreen({ title, intro, note, children }: { title: string; intro: string; note: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const scroll = useRef<ScrollView>(null);
  const contentHeight = useRef(0);

  // The answer appears under the last field, where the keyboard would hide it.
  const showNewAnswer = (_width: number, height: number) => {
    const grewBy = height - contentHeight.current;
    contentHeight.current = height;
    if (grewBy > ANSWER_MIN_HEIGHT && Keyboard.isVisible()) scroll.current?.scrollToEnd({ animated: true });
  };
  return (
    <View className="flex-1 bg-black">
      <StandardHeader title="Calculator" leading={<BackButton />} centered />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "android" ? "height" : undefined}>
        <ScrollView
          ref={scroll}
          onContentSizeChange={showNewAnswer}
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
            paddingBottom: insets.bottom + 40,
            gap: 24,
          }}
          {...headerScrollIndicator}
        >
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={projectStyles.title}>{title}</Text>
            <Text style={projectStyles.body}>{intro}</Text>
          </View>
          {children}
          <Text style={projectStyles.small}>{note}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function CalcField({ label, value, onChange, error, whole = false, placeholder = "0" }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** Whole numbers only, such as months or shares. */
  whole?: boolean;
  placeholder?: string;
}) {
  return (
    <AppTextField
      label={label}
      value={value}
      onChangeText={onChange}
      error={error}
      placeholder={placeholder}
      keyboardType={whole ? "number-pad" : "decimal-pad"}
    />
  );
}

export function CalcChoice<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.choiceLabel}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={option.label}
              onPress={() => { if (!selected) onChange(option.value); }}
              style={({ pressed }) => [styles.choice, selected && styles.choiceSelected, pressed && styles.pressed]}
            >
              <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

type Row = { label: string; value: string };

/** The answer, read out when it changes, with the figures behind it. */
export function CalcResult({ label, value, negative = false, rows = [] }: { label: string; value: string; negative?: boolean; rows?: Row[] }) {
  return (
    <Card style={{ gap: 16 }}>
      <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${label}: ${value}`}>
        <Text style={projectStyles.small}>{label}</Text>
        <Text style={[styles.answer, negative && styles.negative]} adjustsFontSizeToFit minimumFontScale={0.5} numberOfLines={1}>{value}</Text>
      </View>
      {rows.length > 0 ? (
        <View style={styles.rows}>
          {rows.map((row) => (
            <View key={row.label} accessible accessibilityLabel={`${row.label}: ${row.value}`} style={styles.row}>
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={styles.rowValue}>{row.value}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  choiceLabel: { color: "#FFFFFF", fontFamily: "Figtree-Medium", fontSize: 16, lineHeight: 22 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 48, justifyContent: "center", paddingHorizontal: 18, borderRadius: 24, backgroundColor: "#1E293B" },
  choiceSelected: { backgroundColor: "#10B981" },
  pressed: { opacity: 0.8 },
  choiceText: { color: "#CBD5E1", fontFamily: "Figtree-Medium", fontSize: 15, lineHeight: 21 },
  choiceTextSelected: { color: "#000000" },
  answer: { color: "#34D399", fontFamily: "Figtree-Bold", fontSize: 36, lineHeight: 44, fontVariant: ["tabular-nums"] },
  negative: { color: "#F87171" },
  rows: { gap: 10 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 16 },
  rowLabel: { flex: 1, color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 16, lineHeight: 23 },
  rowValue: { flexShrink: 1, textAlign: "right", color: "#F1F5F9", fontFamily: "Figtree-Medium", fontSize: 16, lineHeight: 23, fontVariant: ["tabular-nums"] },
});
