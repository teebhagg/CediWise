import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { Card } from "@/components/Card";
import { ProgressRing } from "@/components/ProgressRing";
import { SalaryInput } from "@/components/SalaryInput";
import { useAuth } from "@/hooks/useAuth";
import { useProfileVitals } from "@/hooks/useProfileVitals";
import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PayeVerificationSection } from "@/components/features/salary/PayeVerificationSection";
import { computeGhanaTax2026Monthly } from "@/utils/ghanaTax";
import { formatCurrency } from "@/utils/formatCurrency";
import { parsePositiveGhsAmount } from "@/utils/parsePositiveGhsAmount";
import {
  getTaxConfigSnapshot,
  isTaxEstimateUsable,
  subscribeTaxConfig,
  type TaxConfig,
  type TaxConfigSnapshot,
} from "@/utils/taxSync";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

const stripFormatting = (text: string) => text.replace(/[,₵\s]/g, "");
const toNumber = (s: string) => {
  const n = parseFloat(stripFormatting(s));
  return Number.isFinite(n) ? n : 0;
};

export default function SalaryCalculatorScreen() {
  const salaryCalculator = useFeatureIntro("salary-calculator", useAuth().user?.id);
  const headerScrollIndicator = useHeaderScrollIndicator();
  const router = useRouter();
  const { user } = useAuth();
  const { vitals } = useProfileVitals(user?.id);
  const [salaryOverride, setSalaryOverride] = useState<string | null>(null);
  const [comparisonCurrentSalary, setComparisonCurrentSalary] = useState("");
  const [comparisonOfferSalary, setComparisonOfferSalary] = useState("");
  const [estimateTaxOverride, setEstimateTaxOverride] = useState<boolean | null>(null);
  const salary = salaryOverride ?? (
    vitals?.setup_completed && (vitals.stable_salary ?? 0) > 0
      ? String(vitals.stable_salary)
      : ""
  );
  const estimateTaxEnabled = estimateTaxOverride ?? (vitals?.auto_tax ?? true);
  const insets = useSafeAreaInsets();

  const [taxConfig, setTaxConfig] = useState<TaxConfig | null>(null);
  const [taxSnapshot, setTaxSnapshot] = useState<TaxConfigSnapshot | null>(null);

  useEffect(() => {
    let mounted = true;
    const unsubscribe = subscribeTaxConfig((snapshot) => {
      setTaxSnapshot(snapshot);
      setTaxConfig(snapshot.config);
    });
    void getTaxConfigSnapshot().then((snapshot) => {
      if (!mounted) return;
      setTaxSnapshot(snapshot);
      setTaxConfig(snapshot.config);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const gross = toNumber(salary);
  const comparisonCurrentGross = parsePositiveGhsAmount(comparisonCurrentSalary);
  const comparisonOfferGross = parsePositiveGhsAmount(comparisonOfferSalary);
  const taxEstimateReady = taxSnapshot !== null && (
    isTaxEstimateUsable(taxSnapshot) || taxSnapshot.source === "bundled"
  );
  const comparisonTaxConfig = taxSnapshot && isTaxEstimateUsable(taxSnapshot)
    ? taxSnapshot.config
    : null;
  const comparisonRulesReady = comparisonTaxConfig !== null;
  const breakdown =
    gross > 0 && taxEstimateReady
      ? computeGhanaTax2026Monthly(gross, taxConfig ?? undefined)
      : { ssnit: 0, nhifTransfer: 0, paye: 0, netTakeHome: 0 };
  const net = estimateTaxEnabled && taxEstimateReady ? breakdown.netTakeHome : gross;
  const comparisonCurrentBreakdown = comparisonCurrentGross !== null && comparisonRulesReady
    ? computeGhanaTax2026Monthly(comparisonCurrentGross, comparisonTaxConfig)
    : null;
  const comparisonOfferBreakdown = comparisonOfferGross !== null && comparisonRulesReady
    ? computeGhanaTax2026Monthly(comparisonOfferGross, comparisonTaxConfig)
    : null;
  const comparisonMonthlyChange = comparisonCurrentBreakdown && comparisonOfferBreakdown
    ? comparisonOfferBreakdown.netTakeHome - comparisonCurrentBreakdown.netTakeHome
    : null;

  const handleToggleTax = async () => {
    if (!taxEstimateReady) return;
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    setEstimateTaxOverride(!estimateTaxEnabled);
  };

  const handleSaveToVitals = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // ignore
    }
    router.push("/vitals?mode=edit");
  };

  return (
    <View
      style={{ flex: 1, backgroundColor: "black" }}
      className="flex-1 bg-background">
      <FeatureIntroSheet intro={FEATURE_INTROS["salary-calculator"]} isOpen={salaryCalculator.isOpen} onOpenChange={salaryCalculator.onOpenChange} />
      {usesIOS26NativeHeader() ? <Stack.Screen options={{
        title: "Tax & salary calculator",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
<FeatureIntroButton key="intro" title="Tax and salary calculator" onPress={salaryCalculator.open} />
          ]}</View>
        ),
      }} /> : <StandardHeader
        title="Tax & salary calculator"
        centered
        leading={<BackButton />}
        actions={[<FeatureIntroButton key="intro" title="Tax and salary calculator" onPress={salaryCalculator.open} />]}
      />}

      <KeyboardAvoidingView
        className="flex-1 bg-background"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingBottom: insets.bottom + 40,
            paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
          <Text className="text-white text-xl font-bold">
            Tax & salary calculator
          </Text>
          <Text className="text-slate-400 text-sm mt-1">
            Estimate SSNIT and PAYE from your monthly gross salary.
          </Text>
          <Text className="text-slate-500 text-xs mt-2 leading-5">
            This estimate treats gross pay as insurable basic salary. Allowances, benefits, reliefs, bonuses, and other income can change payroll results.
          </Text>
          {taxSnapshot && (
            <Text className="text-slate-500 text-xs mt-2">
              {taxSnapshot.source === "server" ? "Server tax rules" : taxSnapshot.source === "cache" ? "Saved tax rules" : "Built-in tax rules"}
              {taxSnapshot.ruleVersion ? ` · ${taxSnapshot.ruleVersion}` : ""}
              {taxSnapshot.effectiveFrom ? ` · effective ${taxSnapshot.effectiveFrom}` : ""}
              {taxSnapshot.validatedAt ? ` · validated ${new Date(taxSnapshot.validatedAt).toLocaleDateString()}` : ""}
              {taxSnapshot.source === "cache" && taxSnapshot.serverUpdatedAt ? ` · server updated ${new Date(taxSnapshot.serverUpdatedAt).toLocaleDateString()}` : ""}
            </Text>
          )}
          {taxEstimateReady && taxSnapshot?.sourceUrl && (
            <Pressable
              onPress={() => void Linking.openURL(taxSnapshot.sourceUrl!)}
              accessibilityRole="link"
              accessibilityLabel="Open the official tax rule source"
              className="mt-1 min-h-[44px] justify-center"
            >
              <Text className="text-emerald-400 text-xs underline">View official rule source</Text>
            </Pressable>
          )}

          {taxSnapshot?.source === "bundled" && (
            <Card tone="warning" padding="sm" className="mt-4">
              <Text className="text-amber-200 text-sm font-semibold">Built-in tax estimate</Text>
              <Text className="text-amber-100/80 text-xs mt-1">
                Using the tax rules built into the app. No newer reviewed rule has been received on this device.
              </Text>
            </Card>
          )}

          {!taxEstimateReady && (
            <Card tone="warning" padding="sm" className="mt-4">
              <Text className="text-amber-200 text-sm font-semibold">Current tax estimate unavailable</Text>
              <Text className="text-amber-100/80 text-xs mt-1">
                Connect to fetch reviewed tax rules. A saved rule is available offline after its source and validation are confirmed.
              </Text>
            </Card>
          )}

          <View className="mt-6">
            <SalaryInput
              value={salary}
              onChangeText={(value) => setSalaryOverride(value)}
              placeholder="0.00"
              label="Monthly gross salary (GHS)"
            />
          </View>

          <Card className="mt-5">
            <Text className="text-white text-base font-semibold">Compare another offer</Text>
            <Text className="text-slate-400 text-xs mt-1 leading-5">
              Enter both monthly gross salaries to compare estimated take-home pay. This uses validated tax rules and excludes bonuses, allowances, reliefs, and other income.
            </Text>
            <View className="mt-3">
              <SalaryInput
                value={comparisonCurrentSalary}
                onChangeText={setComparisonCurrentSalary}
                placeholder="0.00"
                label="Current monthly gross salary (GHS)"
                preserveRawText
              />
            </View>
            <View className="mt-3">
              <SalaryInput
                value={comparisonOfferSalary}
                onChangeText={setComparisonOfferSalary}
                placeholder="0.00"
                label="Offer monthly gross salary (GHS)"
                preserveRawText
              />
            </View>
            {!!(comparisonCurrentSalary.trim() || comparisonOfferSalary.trim()) && !comparisonRulesReady && (
              <Text className="text-amber-200 text-xs mt-3" accessibilityRole="alert">
                Comparison needs a validated server rule or saved validated rule. The built-in fallback remains available for the main estimate.
              </Text>
            )}
            {(comparisonCurrentSalary.trim() && comparisonCurrentGross === null) || (comparisonOfferSalary.trim() && comparisonOfferGross === null) ? (
              <Text className="text-amber-200 text-xs mt-3" accessibilityRole="alert">
                Enter a positive GHS amount with no more than two decimal places.
              </Text>
            ) : null}
            {comparisonRulesReady && (!comparisonCurrentSalary.trim() || !comparisonOfferSalary.trim()) && (
              <Text className="text-slate-300 text-xs mt-3">
                Enter both gross salaries to see the comparison. These fields are separate from your saved salary and tax setting.
              </Text>
            )}
            {comparisonCurrentBreakdown && comparisonOfferBreakdown && (
              <View className="mt-4 border-t border-white/10 pt-3">
                <View className="flex-row justify-between gap-3">
                  <Text className="text-slate-300 text-sm flex-1">Current estimated take-home</Text>
                  <Text className="text-white text-sm font-semibold">₵{formatCurrency(comparisonCurrentBreakdown.netTakeHome)} / month</Text>
                </View>
                <View className="flex-row justify-between gap-3 mt-2">
                  <Text className="text-slate-300 text-sm flex-1">Offer estimated take-home</Text>
                  <Text className="text-white text-sm font-semibold">₵{formatCurrency(comparisonOfferBreakdown.netTakeHome)} / month</Text>
                </View>
                <Text className="text-slate-400 text-xs mt-1">
                  Current SSNIT ₵{formatCurrency(comparisonCurrentBreakdown.ssnit)} · PAYE ₵{formatCurrency(comparisonCurrentBreakdown.paye)}
                </Text>
                <Text className="text-slate-400 text-xs mt-1">
                  Offer SSNIT ₵{formatCurrency(comparisonOfferBreakdown.ssnit)} · PAYE ₵{formatCurrency(comparisonOfferBreakdown.paye)}
                </Text>
                <Text className="text-emerald-300 text-xs mt-2">
                  Monthly change: {comparisonMonthlyChange !== null && comparisonMonthlyChange >= 0 ? "+" : "−"}₵{formatCurrency(Math.abs(comparisonMonthlyChange ?? 0))}
                </Text>
                <View className="mt-3 border-t border-white/10 pt-3">
                  <Text className="text-slate-300 text-sm">
                    Annualized take-home (12 × monthly estimate)
                  </Text>
                  <Text className="text-white text-sm mt-1">
                    Current ₵{formatCurrency(comparisonCurrentBreakdown.netTakeHome * 12)} · Offer ₵{formatCurrency(comparisonOfferBreakdown.netTakeHome * 12)}
                  </Text>
                </View>
                <Text className="text-slate-500 text-[11px] mt-2">
                  Both figures use the same validated tax rules. Annualized figures multiply monthly estimates by 12; they are not an annual payroll calculation.
                </Text>
              </View>
            )}
          </Card>

          <Pressable
            onPress={handleToggleTax}
            disabled={!taxEstimateReady}
            className={`min-h-[44px] px-3.5 py-3 rounded-[1.75rem] border mt-4 ${estimateTaxEnabled && taxEstimateReady ? "bg-emerald-500/20 border-emerald-500/35" : "bg-slate-400/10 border-slate-400/25"}`}
            style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}
            accessibilityRole="button"
            accessibilityLabel="Toggle tax estimation">
            <Text className="text-slate-200 font-medium text-[13px]">
              Apply SSNIT & PAYE: {taxEstimateReady ? (estimateTaxEnabled ? "On" : "Off") : "Unavailable"}
            </Text>
            <Text className="text-slate-400 text-xs mt-1.5">
              Turn off if your salary is already net.
            </Text>
          </Pressable>

          {gross > 0 && taxEstimateReady && (
            <View className="mt-6">
              <ProgressRing
                salary={gross}
                breakdown={{
                  ssnit: estimateTaxEnabled ? breakdown.ssnit : 0,
                  nhifTransfer: estimateTaxEnabled ? breakdown.nhifTransfer : 0,
                  paye: estimateTaxEnabled ? breakdown.paye : 0,
                  netTakeHome: net,
                  gross,
                }}
              />
            </View>
          )}

          {taxEstimateReady && <PayeVerificationSection
            grossMonthly={gross}
            mandatedPaye={gross > 0 ? breakdown.paye : 0}
            mandatedSsnit={gross > 0 ? breakdown.ssnit : 0}
            taxConfig={taxConfig}
            isSignedIn={!!user}
            onSavePress={handleSaveToVitals}
            onSaveRequiresAuth={() => router.push("/auth")}
          />}

          <Card className="mt-6">
            <Text className="text-slate-400 text-xs">
              For educational purposes only. This is not financial, legal, or
              tax advice. Verify with GRA or a qualified advisor.
            </Text>
          </Card>

          {vitals?.setup_completed && (
            <Pressable
              onPress={handleSaveToVitals}
              className="mt-4 flex-row items-center justify-center min-h-[44px]"
              accessibilityRole="button"
              accessibilityLabel="Save to profile">
              <Text className="text-emerald-400 text-sm font-medium">
                Save to profile →
              </Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
