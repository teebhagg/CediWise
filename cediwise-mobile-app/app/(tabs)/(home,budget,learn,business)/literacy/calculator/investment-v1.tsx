import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { DEFAULT_STANDARD_HEIGHT, ExpandedHeader } from "@/components/CediWiseHeader";
import { estimateShareReturn, parseCediAmount, parseShareCount } from "@/calculators/literacy-extras";
import { formatCurrency } from "@/utils/formatCurrency";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { getExpandedHeaderNativeScrollPaddingTop, getNativeExpandedHeaderSnapProps, getNativeHeaderScrollInsetAdjustmentBehavior, usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import React, { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const inputStyle = "bg-slate-900 border border-slate-700 rounded-2xl px-4 py-3 text-white";

export default function InvestmentCalculatorScreen() {
  const [shares, setShares] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [dividend, setDividend] = useState("");
  const insets = useSafeAreaInsets();
  const indicator = useHeaderScrollIndicator();
  const { scrollY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();
  const shareCount = parseShareCount(shares);
  const purchaseValue = parseCediAmount(purchasePrice);
  const saleValue = parseCediAmount(salePrice);
  const dividendValue = dividend.trim() === "" ? 0 : parseCediAmount(dividend);
  const result = useMemo(() => shareCount === null || purchaseValue === null || saleValue === null || dividendValue === null ? null : estimateShareReturn({
    shares: shareCount,
    purchasePricePerShare: purchaseValue,
    salePricePerShare: saleValue,
    dividendPerShare: dividendValue,
  }), [shareCount, purchaseValue, saleValue, dividendValue]);
  const hasInput = [shares, purchasePrice, salePrice, dividend].some((value) => value.trim() !== "");

  return (
    <View collapsable={usesIOS26NativeHeader() ? false : undefined} style={{ flex: 1, backgroundColor: "black" }}>
      <ExpandedHeader scrollY={scrollY} title="Share Return Estimate" subtitle="For educational purposes only" centered={false} leading={<BackButton />} />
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
          <Field label="Number of shares" value={shares} setValue={setShares} keyboardType="number-pad" />
          <Field label="Purchase price per share (GHS)" value={purchasePrice} setValue={setPurchasePrice} keyboardType="decimal-pad" />
          <Field label="Sale price per share (GHS)" value={salePrice} setValue={setSalePrice} keyboardType="decimal-pad" />
          <Field label="Total dividend per share for the period (GHS)" value={dividend} setValue={setDividend} keyboardType="decimal-pad" />
          {hasInput && !result && <Text accessibilityRole="alert" className="text-red-300 mt-4">Enter a positive whole number of shares, a purchase price greater than zero, valid prices and dividends up to GHS 1 billion, and estimated totals no greater than GHS 1 billion.</Text>}
          {result && hasInput && (
            <Card padding="sm" className="mt-6">
              <Text className="text-emerald-400 font-semibold mb-3">Estimated gross result</Text>
              <View className="gap-2">
                <Line label="Purchase cost" amount={result.purchaseCost} />
                <Line label="Sale proceeds" amount={result.saleProceeds} />
                <Line label="Dividends received" amount={result.dividends} />
                <View className="h-px bg-slate-700 my-1" />
                <Line label="Gross gain / loss" amount={result.grossGain} signed />
                <Line label="Total return for this period" amount={result.returnPercent} percent />
              </View>
            </Card>
          )}
          <Text className="text-slate-400 text-sm leading-5 mt-5">This simple estimate uses the figures you enter. It does not include broker commissions, market charges, taxes, reinvested dividends, or changes in dividend entitlement. It is not an annualized return or a prediction. Confirm current prices and charges with a licensed broker.</Text>
        </Animated.ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({ label, value, setValue, keyboardType }: { label: string; value: string; setValue: (value: string) => void; keyboardType: "number-pad" | "decimal-pad" }) {
  return <><Text className="text-slate-300 mt-5 mb-2">{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={setValue} placeholder="0" placeholderTextColor="#64748b" keyboardType={keyboardType} className={inputStyle} /></>;
}

function Line({ label, amount, signed = false, percent = false }: { label: string; amount: number; signed?: boolean; percent?: boolean }) {
  const text = percent ? `${amount.toFixed(2)}%` : `₵${formatCurrency(Math.abs(amount))}`;
  return <View className="flex-row justify-between gap-3"><Text className="flex-1 flex-wrap text-slate-300">{label}</Text><Text className="shrink-0 text-slate-200">{signed && amount < 0 ? "−" : signed && amount > 0 ? "+" : ""}{text}</Text></View>;
}
