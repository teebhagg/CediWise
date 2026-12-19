import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { DEFAULT_STANDARD_HEIGHT, StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useSmeLedger } from "@/hooks/useSmeLedger";
import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import { parseSMEAmountText, parseSMEMoMoText } from "@/utils/smeMoMoTextImport";
import type { ParsedSMEMoMoDraft } from "@/utils/smeMoMoTextImport";
import { calculateVAT } from "@/utils/vatEngine";
import { Stack, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

export default function ImportMoMoTextScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { categories } = useSmeLedger();
  const [text, setText] = useState("");
  const categoryChoices = useMemo(() => ({
    income: categories.filter((category) => category.type === "income").map((category) => category.name),
    expense: categories.filter((category) => category.type === "expense").map((category) => category.name),
  }), [categories]);
  type ReviewDraft = { key: string; value: ParsedSMEMoMoDraft; amountText: string };
  const [drafts, setDrafts] = useState<ReviewDraft[]>([]);
  useEffect(() => {
    if (Platform.OS === "ios") {
      AccessibilityInfo.announceForAccessibility(`${drafts.length} reviewable draft${drafts.length === 1 ? "" : "s"} found`);
    }
  }, [drafts.length]);
  const updateMessageText = (nextText: string) => {
    setText(nextText);
    const parsed = parseSMEMoMoText(nextText, {
      expenseCategory: categories.find((category) => category.type === "expense")?.name,
      incomeCategory: categories.find((category) => category.type === "income")?.name,
    });
    setDrafts(parsed.map((value, index) => ({ key: `${index}-${value.amount}-${value.description}`, value, amountText: String(value.amount) })));
  };

  const updateDraft = (key: string, patch: Partial<ParsedSMEMoMoDraft>) => {
    setDrafts((current) => current.map((item) => {
      if (item.key !== key) return item;
      const value = { ...item.value, ...patch };
      if (patch.amount !== undefined || patch.vatApplicable !== undefined) {
        value.vatAmount = calculateVAT(value.amount, value.vatApplicable);
      }
      return { ...item, value };
    }));
  };

  const updateAmount = (key: string, amountText: string) => {
    setDrafts((current) => current.map((item) => {
      if (item.key !== key) return item;
      const amount = parseSMEAmountText(amountText);
      const valid = amount !== null && amount > 0;
      return {
        ...item,
        amountText,
        value: valid
          ? { ...item.value, amount, vatAmount: calculateVAT(amount, item.value.vatApplicable) }
          : item.value,
      };
    }));
  };

  const validDrafts = drafts.length > 0 && drafts.every(({ value, amountText }) =>
    parseSMEAmountText(amountText) === value.amount && value.description.trim().length > 0 &&
    isValidDate(value.transactionDate) &&
    value.category.trim().length > 0,
  );

  const addDraftsForReview = () => {
    const store = useSMELedgerStore.getState();
    drafts.forEach(({ value }) => store.addToDraftBatch(value));
    router.replace("/sme/batch-transaction");
  };

  return (
    <View style={styles.root}>
      {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: "Import MoMo records", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal" }} /> : <StandardHeader title="Import MoMo records" leading={<BackButton />} centered />}
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + DEFAULT_STANDARD_HEIGHT + 16, paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
        <Text style={styles.heading}>Paste MoMo messages or statement CSV</Text>
        <Text style={styles.body}>Parsing stays on this device. Paste one message per line, or CSV with Date, Description, Debit/Credit columns or Amount and Type columns. CSV direction must be explicit; unsupported and ambiguous rows are skipped. Review every draft, including its direction, date, category and VAT choice, before adding it to the batch.</Text>
        <TextInput
          accessibilityLabel="Paste MoMo messages or statement CSV"
          accessibilityHint="Paste messages one per line or a CSV statement with date, description, and explicit transaction direction. Text is processed on this device."
          multiline
          textAlignVertical="top"
          value={text}
          onChangeText={updateMessageText}
          placeholder="Payment made for GHS 25.00 to Merchant..."
          placeholderTextColor="#64748B"
          style={styles.input}
        />
        <Text style={styles.count} accessibilityLiveRegion="polite">{drafts.length} reviewable draft{drafts.length === 1 ? "" : "s"} found</Text>
        {drafts.map(({ key, value, amountText }) => (
          <View key={key} style={styles.preview}>
            <View style={styles.row}>
              <Text style={styles.body}>Direction: {value.type === "income" ? "Income" : "Expense"}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Direction is ${value.type}. Change to ${value.type === "income" ? "expense" : "income"}.`}
                onPress={() => {
                  const type = value.type === "income" ? "expense" : "income";
                  updateDraft(key, {
                    type,
                    category: categoryChoices[type][0] ?? "Uncategorized",
                  });
                }}
                style={styles.categoryAction}
              >
                <Text style={styles.categoryActionText}>Change direction</Text>
              </Pressable>
            </View>
            <TextInput accessibilityLabel="Transaction description" value={value.description} onChangeText={(description) => updateDraft(key, { description })} style={styles.field} />
            <TextInput accessibilityLabel="Transaction amount in Ghana cedis" value={amountText} onChangeText={(amount) => updateAmount(key, amount)} keyboardType="decimal-pad" style={styles.field} />
            <TextInput accessibilityLabel="Transaction date in year month day format" accessibilityHint="Use YYYY-MM-DD" value={value.transactionDate} onChangeText={(transactionDate) => updateDraft(key, { transactionDate })} autoCapitalize="none" style={styles.field} />
            <Text style={styles.body} accessibilityLiveRegion="polite">Category: {value.category}</Text>
            <View style={styles.row}>
              <Text style={styles.body}>VAT applicable</Text>
              <Switch accessibilityLabel="VAT applicable for this imported transaction" value={value.vatApplicable} onValueChange={(vatApplicable) => updateDraft(key, { vatApplicable })} />
            </View>
            {categoryChoices[value.type].length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Change category for ${value.description}. Current category: ${value.category}`} accessibilityHint="Cycles to the next category for this transaction type." onPress={() => {
                const choices = categoryChoices[value.type];
                const index = choices.indexOf(value.category);
                updateDraft(key, { category: choices[(index + 1) % choices.length]! });
              }} style={styles.categoryAction}><Text style={styles.categoryActionText}>Change category</Text></Pressable>
            ) : null}
          </View>
        ))}
        {drafts.length > 0 && !validDrafts ? (
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.body}>
            Fix each draft before review: enter an amount greater than zero, a description, a valid date in YYYY-MM-DD format, and a category.
          </Text>
        ) : null}
        <PrimaryButton disabled={!validDrafts} onPress={addDraftsForReview} accessibilityLabel={`Add ${drafts.length} MoMo drafts for review`}>
          <Text style={styles.buttonText}>Review drafts</Text>
        </PrimaryButton>
      </ScrollView>
    </View>
  );
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  content: { paddingHorizontal: 20, gap: 16 },
  heading: { color: "#F8FAFC", fontSize: 22, fontWeight: "700" },
  body: { color: "#CBD5E1", fontSize: 14, lineHeight: 21 },
  input: { minHeight: 180, borderWidth: 1, borderColor: "#334155", borderRadius: 14, padding: 14, color: "#F8FAFC", fontSize: 15, lineHeight: 22, backgroundColor: "#0F172A" },
  count: { color: "#6EE7B7", fontSize: 14, fontWeight: "600" },
  preview: { borderWidth: 1, borderColor: "#334155", borderRadius: 12, padding: 12, gap: 6 },
  field: { borderWidth: 1, borderColor: "#334155", borderRadius: 8, color: "#F8FAFC", fontSize: 15, padding: 10, minHeight: 44 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  categoryAction: { minHeight: 44, justifyContent: "center" },
  categoryActionText: { color: "#6EE7B7", fontSize: 14, fontWeight: "600" },
  buttonText: { color: "#020617", fontSize: 16, fontWeight: "700" },
});
