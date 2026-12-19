import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { DEFAULT_STANDARD_HEIGHT, ExpandedHeader } from "@/components/CediWiseHeader";
import { estimateVat, parseCediAmount } from "@/calculators/literacy-extras";
import { formatCurrency } from "@/utils/formatCurrency";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { getExpandedHeaderNativeScrollPaddingTop, getNativeExpandedHeaderSnapProps, getNativeHeaderScrollInsetAdjustmentBehavior, usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import React, { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const inputStyle = "bg-slate-900 border border-slate-700 rounded-2xl px-4 py-3 text-white";

export default function VatCalculatorScreen() {
  const [sales, setSales] = useState("");
  const [purchases, setPurchases] = useState("");
  const insets = useSafeAreaInsets();
  const indicator = useHeaderScrollIndicator();
  const { scrollY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();
  const salesValue = parseCediAmount(sales);
  const purchaseValue = purchases.trim() === "" ? 0 : parseCediAmount(purchases);
  const result = useMemo(() => salesValue === null || purchaseValue === null ? null : estimateVat({ taxableSales: salesValue, eligiblePurchases: purchaseValue }), [salesValue, purchaseValue]);
  const hasInput = sales.trim() !== "" || purchases.trim() !== "";

  return (
    <View collapsable={usesIOS26NativeHeader() ? false : undefined} style={{ flex: 1, backgroundColor: "black" }}>
      <ExpandedHeader scrollY={scrollY} title="VAT Estimate" subtitle="For educational purposes only" centered={false} leading={<BackButton />} />
      <KeyboardAvoidingView collapsable={usesIOS26NativeHeader() ? false : undefined} style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 0 : insets.top}>
        <Animated.ScrollView
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          snapToOffsets={usesIOS26NativeHeader() ? undefined : [0, expandedHeight - DEFAULT_STANDARD_HEIGHT]}
          snapToEnd={false}
          decelerationRate="fast"
          {...getNativeExpandedHeaderSnapProps(expandedHeight)}
          contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, paddingTop: getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, { expandedHeight, contentGap: 12 }) }}
          {...indicator}
        >
          <Text className="text-slate-300 mt-6 mb-2">Standard-rated taxable sales before tax (GHS)</Text>
          <TextInput accessibilityLabel="Standard-rated taxable sales before tax in Ghana cedis" value={sales} onChangeText={setSales} placeholder="0.00" placeholderTextColor="#64748b" keyboardType="decimal-pad" className={inputStyle} />
          <Text className="text-slate-300 mt-5 mb-2">Eligible standard-rated purchases before tax (GHS)</Text>
          <TextInput accessibilityLabel="Eligible standard-rated purchases before tax in Ghana cedis" value={purchases} onChangeText={setPurchases} placeholder="0.00" placeholderTextColor="#64748b" keyboardType="decimal-pad" className={inputStyle} />

          {hasInput && !result && <Text accessibilityRole="alert" className="text-red-300 mt-4">Enter valid amounts from GHS 0 to GHS 1 billion, using up to two decimal places.</Text>}
          {result && hasInput && (
            <Card padding="sm" className="mt-6">
              <Text className="text-emerald-400 font-semibold mb-3">Estimated VAT and levies</Text>
              <View className="gap-2">
                <Line label="Output tax on sales (20%)" amount={result.outputTotal} />
                <Line label="Eligible input tax (20%)" amount={result.inputTotal} />
                <View className="h-px bg-slate-700 my-1" />
                <Line label={result.status === "payable" ? "Estimated net payable" : result.status === "input-credit" ? "Excess input tax credit" : "Estimated net tax"} amount={Math.abs(result.net)} strong />
              </View>
            </Card>
          )}
          <Text className="text-slate-400 text-sm leading-5 mt-5">Estimate assumes all entered sales and purchases qualify at the standard combined rate (15% VAT + 2.5% NHIL + 2.5% GETFund). It does not decide eligibility, exemptions, adjustments, or filing treatment. An excess input credit does not automatically result in a cash refund. Confirm your position with GRA or a qualified tax professional.</Text>
        </Animated.ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Line({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) {
  return <View className="flex-row justify-between gap-3"><Text className={`flex-1 flex-wrap ${strong ? "text-white font-semibold" : "text-slate-300"}`}>{label}</Text><Text className={`shrink-0 ${strong ? "text-white font-semibold" : "text-slate-200"}`}>₵{formatCurrency(amount)}</Text></View>;
}
