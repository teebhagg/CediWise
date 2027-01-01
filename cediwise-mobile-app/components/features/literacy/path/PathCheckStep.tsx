import { AppTextField } from "@/components/AppTextField";
import { Card } from "@/components/Card";
import { CalcChoice, CalcField } from "@/components/features/literacy/calculators/CalculatorParts";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { SecondaryButton } from "@/components/SecondaryButton";
import type { LearningPath } from "@/constants/learningPaths";
import { useAppToast } from "@/hooks/useAppToast";
import { fieldError, type CheckInputs, type CheckResult } from "@/utils/learningPathChecks";
import { useEffect } from "react";
import { Share, StyleSheet, Text, View } from "react-native";

/** The person's own figures, what they mean, and a message ready to send. */
export function PathCheckStep({ path, inputs, onInput, onAnswerTop }: {
  path: LearningPath;
  inputs: CheckInputs;
  onInput: (id: string, value: string) => void;
  /** Where the answer starts within this step, or null while there is none. */
  onAnswerTop: (top: number | null) => void;
}) {
  const { title, intro, fields, run } = path.check;
  const result = run(inputs);
  const hasResult = result !== null;
  useEffect(() => { if (!hasResult) onAnswerTop(null); });
  return (
    <View style={{ gap: 24 }}>
      <View style={{ gap: 4 }}>
        <Text style={projectStyles.heading}>{title}</Text>
        <Text style={projectStyles.body}>{intro}</Text>
      </View>
      {fields.map((field) => {
        const value = inputs[field.id] ?? "";
        const onChange = (next: string) => onInput(field.id, next);
        if (field.kind === "choice") {
          return <CalcChoice key={field.id} label={field.label} options={field.options ?? []} value={value} onChange={onChange} />;
        }
        if (field.kind === "text") {
          return <AppTextField key={field.id} label={field.label} value={value} onChangeText={onChange} placeholder={field.placeholder} />;
        }
        return (
          <CalcField
            key={field.id}
            label={field.label}
            value={value}
            onChange={onChange}
            error={fieldError(field, value)}
            whole={field.kind === "whole"}
            // Not "0": here an empty field and a real zero mean different things.
            placeholder={PLACEHOLDER[field.kind]}
          />
        );
      })}
      {result ? (
        <View onLayout={(event) => onAnswerTop(event.nativeEvent.layout.y)}>
          <Answer result={result} />
        </View>
      ) : null}
    </View>
  );
}

const PLACEHOLDER = { amount: "Enter amount", whole: "Enter number", percent: "Enter rate" } as const;

const TONE = { good: "#34D399", look: "#FBBF24", stop: "#F87171" } as const;

function Answer({ result }: { result: CheckResult }) {
  const { showError } = useAppToast();
  const { label, value, tone, note, rows, message } = result;
  return (
    <View style={{ gap: 28 }}>
      <Card style={{ gap: 16 }}>
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${label}: ${value}. ${note}`} style={{ gap: 4 }}>
          <Text style={projectStyles.small}>{label}</Text>
          <Text style={[styles.value, { color: TONE[tone] }]}>{value}</Text>
          <Text style={projectStyles.body}>{note}</Text>
        </View>
        {rows.length > 0 ? (
          <View style={{ gap: 10 }}>
            {rows.map((row) => (
              <View key={row.label} accessible accessibilityLabel={`${row.label}: ${row.value}`} style={styles.row}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                <Text style={styles.rowValue}>{row.value}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Card>
      {message ? (
        <View style={{ gap: 12 }}>
          <Text style={projectStyles.heading}>A message you can send</Text>
          <Text selectable style={projectStyles.body}>{message}</Text>
          <SecondaryButton
            accessibilityHint="Choose an app to send it with. You can edit it first."
            onPress={() => { Share.share({ message }).catch(() => showError("Couldn’t open sharing", "Press and hold the message to copy it.")); }}
          >
            Share this message
          </SecondaryButton>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  value: { fontFamily: "Figtree-Bold", fontSize: 30, lineHeight: 38, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 16 },
  rowLabel: { flex: 1, color: "#CBD5E1", fontFamily: "Figtree-Regular", fontSize: 16, lineHeight: 23 },
  rowValue: { flexShrink: 1, textAlign: "right", color: "#F1F5F9", fontFamily: "Figtree-Medium", fontSize: 16, lineHeight: 23, fontVariant: ["tabular-nums"] },
});
