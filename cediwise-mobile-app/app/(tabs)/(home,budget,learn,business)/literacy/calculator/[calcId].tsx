import {
  calculateBudget,
  calculateCashFlow,
  calculateLoanAmortization,
  calculatePayeSsnit,
  payeBandsFromTaxConfig,
  calculateSavingsGoal,
  assessTbillRate,
  annualRateFractionFromPercent,
  calculateTbillProjection,
  parseTbillDecimal,
  TBILL_TENORS_DAYS,
  type TbillRateAssessment,
} from "@/calculators";
import { BackButton } from "@/components/BackButton";
import {
  DEFAULT_STANDARD_HEIGHT,
  ExpandedHeader,
} from "@/components/CediWiseHeader";
import { formatCurrency } from "@/utils/formatCurrency";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { AppState, KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getExpandedHeaderNativeScrollPaddingTop,
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { useTaxConfig } from "@/hooks/useTaxConfig";
import { supabase } from "@/utils/supabase";

type TbillRateLookupState =
  | { status: "loading"; tenor: string; attempt: number }
  | (TbillRateAssessment & { tenor: string; attempt: number })
  | { status: "error"; tenor: string; attempt: number };

const TBILL_RATE_LOOKUP_TIMEOUT_MS = 12_000;
const UTC_DAY_MS = 86_400_000;

function withTimeout<T>(request: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error("T-Bill rate lookup timed out.")), timeoutMs);
  });
  return Promise.race([Promise.resolve(request), timeout]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });
}

export default function CalculatorScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { calcId } = useLocalSearchParams<{ calcId: string }>();
  const [income, setIncome] = useState("");
  const [grossSalary, setGrossSalary] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [monthlyContribution, setMonthlyContribution] = useState("");
  const [monthsToGoal, setMonthsToGoal] = useState("");
  const [principal, setPrincipal] = useState("");
  const [interestRate, setInterestRate] = useState("");
  const [termMonths, setTermMonths] = useState("");
  const [tbillPrincipal, setTbillPrincipal] = useState("");
  const [tbillRate, setTbillRate] = useState("");
  const [tbillTenor, setTbillTenor] = useState("91");
  const [tbillRateLookup, setTbillRateLookup] = useState<TbillRateLookupState>({ status: "loading", tenor: "91", attempt: 0 });
  const [tbillRateLookupAttempt, setTbillRateLookupAttempt] = useState(0);
  const [cashIncome, setCashIncome] = useState("");
  const [fixedExpenses, setFixedExpenses] = useState("");
  const [variablePct, setVariablePct] = useState("");
  const [cashMonths, setCashMonths] = useState("6");
  const taxConfig = useTaxConfig();
  const isFocused = useIsFocused();

  const insets = useSafeAreaInsets();
  const { scrollY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();

  useEffect(() => {
    if (calcId !== "tbill-simulator-v1" || !isFocused) return;
    let active = true;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;

    async function loadRate() {
      if (!supabase) {
        if (active) setTbillRateLookup({ status: "error", tenor: tbillTenor, attempt: tbillRateLookupAttempt });
        return;
      }
      const request = supabase
        .from("live_tbill_rates")
        .select("tenor, rate, source_name, source_url, issue_date, rate_basis")
        .eq("tenor", `${tbillTenor}-day`)
        .order("issue_date", { ascending: false, nullsFirst: false })
        .order("fetched_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { data, error } = await withTimeout(request, TBILL_RATE_LOOKUP_TIMEOUT_MS);
      if (!active) return;
      if (error) {
        setTbillRateLookup({ status: "error", tenor: tbillTenor, attempt: tbillRateLookupAttempt });
        return;
      }
      const assessment = assessTbillRate(data, Number(tbillTenor));
      setTbillRateLookup({ ...assessment, tenor: tbillTenor, attempt: tbillRateLookupAttempt });
      if (assessment.status === "fresh") {
        const expiresAt = Date.parse(`${assessment.issueDate}T00:00:00.000Z`) + 15 * UTC_DAY_MS;
        expiryTimer = setTimeout(() => {
          if (active) setTbillRateLookupAttempt((attempt) => attempt + 1);
        }, Math.max(0, expiresAt - Date.now()));
      }
    }

    void loadRate().catch(() => {
      if (active) setTbillRateLookup({ status: "error", tenor: tbillTenor, attempt: tbillRateLookupAttempt });
    });
    return () => {
      active = false;
      if (expiryTimer) clearTimeout(expiryTimer);
    };
  }, [calcId, isFocused, tbillRateLookupAttempt, tbillTenor]);

  useEffect(() => {
    if (calcId !== "tbill-simulator-v1") return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && isFocused) {
        setTbillRateLookupAttempt((attempt) => attempt + 1);
      }
    });
    return () => subscription.remove();
  }, [calcId, isFocused]);

  const title =
    calcId === "budget-builder-v1"
      ? "Budget Builder"
      : calcId === "paye-ssnit-v1"
        ? "PAYE & SSNIT Calculator"
        : calcId === "savings-goal-v1"
          ? "Savings Goal Planner"
          : calcId === "loan-amortization-v1"
            ? "Loan Amortization"
            : calcId === "tbill-simulator-v1"
              ? "T-Bill Projection"
              : calcId === "cash-flow-v1"
                ? "Cash Flow Tool"
                : "Calculator";

  const incomeNum = parseFloat(income.replace(/,/g, "")) || 0;
  const grossNum = parseFloat(grossSalary.replace(/,/g, "")) || 0;
  const targetNum = parseFloat(targetAmount.replace(/,/g, "")) || 0;
  const contributionNum =
    parseFloat(monthlyContribution.replace(/,/g, "")) || 0;
  const monthsNum = parseInt(monthsToGoal, 10) || 0;

  const principalNum = parseFloat(principal.replace(/,/g, "")) || 0;
  const interestNum = parseFloat(interestRate.replace(/,/g, "")) || 0;
  const termNum = parseInt(termMonths, 10) || 0;
  const tbillPrincipalNum = parseTbillDecimal(tbillPrincipal);
  const tbillManualRateNum = parseTbillDecimal(tbillRate);
  const tenorNum = Number(tbillTenor);
  const assessedStoredRate = tbillRateLookup.status === "fresh"
    ? assessTbillRate({
        tenor: `${tbillRateLookup.tenor}-day`,
        rate: tbillRateLookup.annualRatePercent,
        source_name: "Bank of Ghana",
        source_url: tbillRateLookup.sourceUrl,
        issue_date: tbillRateLookup.issueDate,
        rate_basis: "interest_rate",
      }, tenorNum)
    : tbillRateLookup;
  const isTbillRateLoading =
    !isFocused ||
    tbillRateLookup.status === "loading" ||
    tbillRateLookup.tenor !== tbillTenor ||
    tbillRateLookup.attempt !== tbillRateLookupAttempt ||
    (tbillRateLookup.status === "fresh" && assessedStoredRate.status !== "fresh");
  const tbillRateDisplayStatus = isTbillRateLoading
    ? "loading"
    : assessedStoredRate.status;
  const cashIncomeNum = parseFloat(cashIncome.replace(/,/g, "")) || 0;
  const fixedExpNum = parseFloat(fixedExpenses.replace(/,/g, "")) || 0;
  const variableNum = parseFloat(variablePct.replace(/,/g, "")) || 0;
  const cashMonthsNum = parseInt(cashMonths, 10) || 6;

  const budgetResult =
    calcId === "budget-builder-v1"
      ? calculateBudget({ monthlyIncome: incomeNum })
      : null;
  const payeResult =
    calcId === "paye-ssnit-v1"
      ? calculatePayeSsnit({
          grossSalary: grossNum,
          ssnitRate: taxConfig.employee_ssnit_rate,
          ssnitMonthlyCap: taxConfig.ssnit_monthly_cap,
          payeBands: payeBandsFromTaxConfig(taxConfig),
        })
      : null;
  const loanResult =
    calcId === "loan-amortization-v1" && principalNum > 0 && termNum > 0
      ? calculateLoanAmortization({
          principal: principalNum,
          annualInterestRate: interestNum / 100,
          termMonths: termNum,
        })
      : null;
  const selectedTbillRate = tbillRateDisplayStatus === "fresh" && assessedStoredRate.status === "fresh"
    ? assessedStoredRate.annualRatePercent
    : tbillManualRateNum;
  const selectedTbillRateFraction = selectedTbillRate === null
    ? null
    : annualRateFractionFromPercent(selectedTbillRate);
  const tbillResult =
    calcId === "tbill-simulator-v1" && !isTbillRateLoading &&
    tbillPrincipalNum !== null && selectedTbillRateFraction !== null
      ? calculateTbillProjection({
          principal: tbillPrincipalNum,
          annualRate: selectedTbillRateFraction,
          tenorDays: tenorNum,
        })
      : null;
  const cashFlowResult =
    calcId === "cash-flow-v1" && cashIncomeNum > 0 && cashMonthsNum > 0
      ? calculateCashFlow({
          monthlyIncome: cashIncomeNum,
          fixedExpenses: fixedExpNum,
          variableExpensePct: variableNum / 100,
          months: cashMonthsNum,
        })
      : null;
  const savingsResult =
    calcId === "savings-goal-v1"
      ? contributionNum > 0 && targetNum > 0
        ? calculateSavingsGoal({
            targetAmount: targetNum,
            monthlyContribution: contributionNum,
          })
        : monthsNum > 0 && targetNum > 0
          ? calculateSavingsGoal({
              targetAmount: targetNum,
              monthsToGoal: monthsNum,
            })
          : null
      : null;

  const inputStyle =
    "bg-slate-800 border border-slate-600 rounded-lg px-4 py-3 text-white text-base";

  return (
    <View
      collapsable={usesIOS26NativeHeader() ? false : undefined}
      style={{ flex: 1, backgroundColor: "black" }}>
      <ExpandedHeader
        scrollY={scrollY}
        title={title}
        subtitle="For educational purposes only"
        centered={false}
        leading={<BackButton />}
      />

      <KeyboardAvoidingView
        collapsable={usesIOS26NativeHeader() ? false : undefined}
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : insets.top}>
        <Animated.ScrollView
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          snapToOffsets={usesIOS26NativeHeader() ? undefined : [0, expandedHeight - DEFAULT_STANDARD_HEIGHT]}
          snapToEnd={false}
          decelerationRate="fast"
          {...getNativeExpandedHeaderSnapProps(expandedHeight)}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingBottom: 40,
            paddingTop: getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
              expandedHeight,
              contentGap: 12,
            }),
          }}
          contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
          keyboardShouldPersistTaps="handled" {...headerScrollIndicator}>
          {calcId === "budget-builder-v1" && (
            <>
              <Text className="text-slate-300 mt-6 mb-2">
                Monthly income (GHS)
              </Text>
              <TextInput
                value={income}
                onChangeText={setIncome}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              {budgetResult && incomeNum > 0 && (
                <Card padding="sm" className="mt-6">
                  <Text className="text-emerald-400 font-semibold mb-3">
                    50/30/20 split
                  </Text>
                  <View className="gap-2">
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Needs (50%)</Text>
                      <Text className="text-white font-medium">
                        ₵{formatCurrency(budgetResult.needsAmount)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Wants (30%)</Text>
                      <Text className="text-white font-medium">
                        ₵{formatCurrency(budgetResult.wantsAmount)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Savings (20%)</Text>
                      <Text className="text-emerald-400 font-medium">
                        ₵{formatCurrency(budgetResult.savingsAmount)}
                      </Text>
                    </View>
                  </View>
                </Card>
              )}
            </>
          )}

          {calcId === "paye-ssnit-v1" && (
            <>
              <Text className="text-slate-300 mt-6 mb-2">
                Monthly gross salary (GHS)
              </Text>
              <TextInput
                value={grossSalary}
                onChangeText={setGrossSalary}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              {payeResult && grossNum > 0 && (
                <Card padding="sm" className="mt-6">
                  <View className="gap-2">
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">SSNIT (5.5%)</Text>
                      <Text className="text-slate-300">
                        ₵{formatCurrency(payeResult.ssnitAmount)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">PAYE</Text>
                      <Text className="text-slate-300">
                        ₵{formatCurrency(payeResult.payeAmount)}
                      </Text>
                    </View>
                    <View className="h-px bg-slate-600 my-2" />
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Net salary</Text>
                      <Text className="text-emerald-400 font-bold">
                        ₵{formatCurrency(payeResult.netSalary)}
                      </Text>
                    </View>
                  </View>
                </Card>
              )}
            </>
          )}

          {calcId === "savings-goal-v1" && (
            <>
              <Text className="text-slate-300 mt-6 mb-2">
                Target amount (GHS)
              </Text>
              <TextInput
                value={targetAmount}
                onChangeText={setTargetAmount}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              <Text className="text-slate-300 mt-4 mb-2">
                Monthly contribution (GHS)
              </Text>
              <TextInput
                value={monthlyContribution}
                onChangeText={setMonthlyContribution}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              <Text className="text-slate-300 mt-4 mb-2">
                Or: Months to reach goal
              </Text>
              <TextInput
                value={monthsToGoal}
                onChangeText={setMonthsToGoal}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              {savingsResult &&
                (contributionNum > 0 || monthsNum > 0) &&
                targetNum > 0 && (
                  <Card padding="sm" className="mt-6">
                    <View className="gap-2">
                      <View className="flex-row justify-between">
                        <Text className="text-slate-400">Monthly to save</Text>
                        <Text className="text-white font-medium">
                          ₵{formatCurrency(savingsResult.monthlyContribution)}
                        </Text>
                      </View>
                      <View className="flex-row justify-between">
                        <Text className="text-slate-400">Months to goal</Text>
                        <Text className="text-emerald-400 font-medium">
                          {savingsResult.monthsToGoal}
                        </Text>
                      </View>
                    </View>
                  </Card>
                )}
            </>
          )}

          {calcId === "loan-amortization-v1" && (
            <>
              <Text className="text-slate-300 mt-6 mb-2">
                Loan amount (GHS)
              </Text>
              <TextInput
                value={principal}
                onChangeText={setPrincipal}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              <Text className="text-slate-300 mt-4 mb-2">
                Annual interest rate (%)
              </Text>
              <TextInput
                value={interestRate}
                onChangeText={setInterestRate}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              <Text className="text-slate-300 mt-4 mb-2">Term (months)</Text>
              <TextInput
                value={termMonths}
                onChangeText={setTermMonths}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              {loanResult && (
                <Card padding="sm" className="mt-6">
                  <View className="gap-2">
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Monthly payment</Text>
                      <Text className="text-emerald-400 font-bold">
                        ₵{formatCurrency(loanResult.monthlyPayment)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Total interest</Text>
                      <Text className="text-slate-300">
                        ₵{formatCurrency(loanResult.totalInterest)}
                      </Text>
                    </View>
                  </View>
                </Card>
              )}
            </>
          )}

          {calcId === "tbill-simulator-v1" && (
            <>
              <Text className="text-slate-300 mt-6 mb-2">Principal (GHS)</Text>
              <TextInput
                value={tbillPrincipal}
                onChangeText={setTbillPrincipal}
                placeholder="Enter a positive amount"
                placeholderTextColor="#64748b"
                keyboardType="decimal-pad"
                accessibilityLabel="Principal amount in Ghana cedis"
                className={inputStyle}
              />
              {tbillPrincipal.trim() !== "" &&
                (tbillPrincipalNum === null || !Number.isFinite(tbillPrincipalNum) || tbillPrincipalNum <= 0) && (
                  <Text className="text-red-400 text-sm mt-2" accessibilityRole="alert">
                    Enter a positive finite principal amount.
                  </Text>
                )}
              <Text className="text-slate-300 mt-4 mb-2">Tenor</Text>
              <View className="flex-row gap-2">
                {TBILL_TENORS_DAYS.map((days) => {
                  const selected = tbillTenor === String(days);
                  return (
                    <Pressable
                      key={days}
                      onPress={() => {
                        if (tbillTenor === String(days)) return;
                        setTbillRateLookup({
                          status: "loading",
                          tenor: String(days),
                          attempt: tbillRateLookupAttempt,
                        });
                        setTbillRate("");
                        setTbillTenor(String(days));
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={`${days} day tenor`}
                      className={`rounded-full border px-4 py-3 ${selected ? "border-emerald-400 bg-emerald-500/15" : "border-slate-600 bg-slate-800"}`}
                    >
                      <Text className={selected ? "text-emerald-300" : "text-slate-300"}>{days} days</Text>
                    </Pressable>
                  );
                })}
              </View>
              <View className="mt-4">
                {tbillRateDisplayStatus === "loading" && (
                  <Text className="text-slate-400" accessibilityLiveRegion="polite">Loading Bank of Ghana rate…</Text>
                )}
                {tbillRateDisplayStatus === "fresh" && tbillRateLookup.status === "fresh" && (
                  <View className="gap-1">
                    <Text className="text-emerald-300" accessibilityLiveRegion="polite">
                      Bank of Ghana interest rate: {tbillRateLookup.annualRatePercent}%
                    </Text>
                    <Text className="text-slate-400 text-sm" accessibilityLiveRegion="polite">
                      BoG issue date: {tbillRateLookup.issueDate}. Rate is within the 14-day freshness window.
                    </Text>
                  </View>
                )}
                {tbillRateDisplayStatus === "stale" && (
                  <Text className="text-amber-300" accessibilityLiveRegion="polite">
                    The latest recorded rate is stale or its source details could not be verified.
                  </Text>
                )}
                {tbillRateDisplayStatus === "unavailable" && (
                  <Text className="text-amber-300" accessibilityLiveRegion="polite">
                    No published rate is available for this tenor.
                  </Text>
                )}
                {tbillRateDisplayStatus === "error" && (
                  <View className="gap-2">
                    <Text className="text-red-300" accessibilityLiveRegion="polite">
                      Could not load a Bank of Ghana rate. You can retry or enter a manual estimate.
                    </Text>
                    <Pressable
                      onPress={() => {
                        const attempt = tbillRateLookupAttempt + 1;
                        setTbillRateLookup({ status: "loading", tenor: tbillTenor, attempt });
                        setTbillRateLookupAttempt(attempt);
                      }}
                      accessibilityRole="button"
                      className="self-start rounded-lg border border-slate-600 px-3 py-2"
                    >
                      <Text className="text-slate-200">Retry rate lookup</Text>
                    </Pressable>
                  </View>
                )}
              </View>
              {tbillRateDisplayStatus !== "loading" && tbillRateDisplayStatus !== "fresh" && (
                <>
                  <Text className="text-slate-300 mt-4 mb-2">Manual annual rate (%)</Text>
                  <TextInput
                    value={tbillRate}
                    onChangeText={setTbillRate}
                    placeholder="Enter an unverified rate"
                    placeholderTextColor="#64748b"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Manual annual interest rate percentage"
                    className={inputStyle}
                  />
                  <Text className="text-amber-300 text-sm mt-2">
                    Manual estimate — source not verified.
                  </Text>
                  {tbillRate.trim() !== "" &&
                    (tbillManualRateNum === null || !Number.isFinite(tbillManualRateNum) || tbillManualRateNum < 0 || tbillManualRateNum > 100) && (
                      <Text className="text-red-400 text-sm mt-2" accessibilityRole="alert">
                        Enter a rate from 0 to 100%.
                      </Text>
                    )}
                </>
              )}
              {tbillResult && (
                <Card padding="sm" className="mt-6">
                  <View className="gap-2">
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Interest earned</Text>
                      <Text className="text-emerald-400 font-medium">
                        ₵{formatCurrency(tbillResult.interestEarned)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Maturity amount</Text>
                      <Text className="text-emerald-400 font-bold">
                        ₵{formatCurrency(tbillResult.maturityAmount)}
                      </Text>
                    </View>
                  </View>
                  <Text className="text-slate-400 text-sm mt-4">
                    Educational estimate using simple interest: principal × annual rate × (days ÷ 365). Auction pricing, taxes, fees, and reinvestment are not included.
                  </Text>
                </Card>
              )}
              {!isTbillRateLoading &&
                tbillPrincipalNum !== null && Number.isFinite(tbillPrincipalNum) && tbillPrincipalNum > 0 &&
                selectedTbillRate !== null && Number.isFinite(selectedTbillRate) && selectedTbillRate >= 0 && selectedTbillRate <= 100 &&
                !tbillResult && (
                  <Text className="text-red-400 text-sm mt-3" accessibilityRole="alert">
                    This amount is too large to estimate safely. Enter a smaller principal.
                  </Text>
                )}
              <Text className="text-slate-400 text-sm mt-4">
                This is an educational estimate only, not an offer, quote, guaranteed return, or personalized investment advice.
              </Text>
            </>
          )}

          {calcId === "cash-flow-v1" && (
            <>
              <Text className="text-slate-300 mt-6 mb-2">
                Monthly income (GHS)
              </Text>
              <TextInput
                value={cashIncome}
                onChangeText={setCashIncome}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              <Text className="text-slate-300 mt-4 mb-2">
                Fixed expenses (GHS)
              </Text>
              <TextInput
                value={fixedExpenses}
                onChangeText={setFixedExpenses}
                placeholder="0"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              <Text className="text-slate-300 mt-4 mb-2">
                Variable expenses (% of income)
              </Text>
              <TextInput
                value={variablePct}
                onChangeText={setVariablePct}
                placeholder="e.g. 30"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              <Text className="text-slate-300 mt-4 mb-2">
                Months to project
              </Text>
              <TextInput
                value={cashMonths}
                onChangeText={setCashMonths}
                placeholder="6"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                className={inputStyle}
              />
              {cashFlowResult && (
                <Card padding="sm" className="mt-6">
                  <View className="gap-2">
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">Avg monthly net</Text>
                      <Text className="text-emerald-400 font-medium">
                        ₵{formatCurrency(cashFlowResult.averageMonthlyNet)}
                      </Text>
                    </View>
                    <View className="flex-row justify-between">
                      <Text className="text-slate-400">
                        Total net ({cashMonthsNum} mo)
                      </Text>
                      <Text className="text-emerald-400 font-bold">
                        ₵{formatCurrency(cashFlowResult.totalNetOverPeriod)}
                      </Text>
                    </View>
                  </View>
                </Card>
              )}
            </>
          )}

          <Card tone="warning" padding="sm" className="mt-8">
            <Text className="text-amber-400 text-sm">
              For educational purposes only. This is not financial, legal, or
              tax advice. Verify with the Bank of Ghana, GRA, or a qualified
              advisor.
            </Text>
          </Card>
        </Animated.ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
