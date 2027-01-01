import {
  annualRateFractionFromPercent, assessTbillRate, calculateTbillProjection, TBILL_TENORS_DAYS, type TbillRateAssessment,
} from "@/calculators";
import { parseCediAmount } from "@/calculators/literacy-extras";
import { SourceLink } from "@/components/features/literacy/SourceLink";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { Pressable } from "@/components/PlatformPressable";
import { money, parsePercent } from "@/utils/calculatorInput";
import { longDate } from "@/utils/moneyProjects/format";
import { supabase } from "@/utils/supabase";
import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { AMOUNT_ERROR, CalcChoice, CalcField, CalcResult, CalculatorScreen, errorFor } from "./CalculatorParts";

type RateLookup = (TbillRateAssessment | { status: "loading" } | { status: "error" }) & { tenor: string; attempt: number };

const LOOKUP_TIMEOUT_MS = 12_000;
const DAY_MS = 86_400_000;

function withTimeout<T>(request: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("T-bill rate lookup timed out")), timeoutMs);
  });
  return Promise.race([Promise.resolve(request), timeout]).finally(() => clearTimeout(timer));
}

/** The latest Bank of Ghana rate we hold. It is only used while it is recent enough. */
function useTbillRate(tenor: string) {
  const [attempt, setAttempt] = useState(0);
  const [lookup, setLookup] = useState<RateLookup>({ status: "loading", tenor, attempt });
  const isFocused = useIsFocused();

  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const settle = (result: TbillRateAssessment | { status: "error" }) => { if (active) setLookup({ ...result, tenor, attempt }); };

    async function load() {
      if (!supabase) return settle({ status: "error" });
      const { data, error } = await withTimeout(
        supabase
          .from("live_tbill_rates")
          .select("tenor, rate, source_name, source_url, issue_date, rate_basis")
          .eq("tenor", `${tenor}-day`)
          .order("issue_date", { ascending: false, nullsFirst: false })
          .order("fetched_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        LOOKUP_TIMEOUT_MS,
      );
      if (error) return settle({ status: "error" });
      const assessment = assessTbillRate(data, Number(tenor));
      settle(assessment);
      if (active && assessment.status === "fresh") {
        // Look again once the rate is too old to use.
        const expiresAt = Date.parse(`${assessment.issueDate}T00:00:00.000Z`) + 15 * DAY_MS;
        expiry = setTimeout(() => setAttempt((n) => n + 1), Math.max(0, expiresAt - Date.now()));
      }
    }

    load().catch(() => settle({ status: "error" }));
    return () => {
      active = false;
      clearTimeout(expiry);
    };
  }, [attempt, isFocused, tenor]);

  useEffect(() => {
    if (!isFocused) return;
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") setAttempt((n) => n + 1); });
    return () => subscription.remove();
  }, [isFocused]);

  const current = lookup.tenor === tenor && lookup.attempt === attempt;
  return { rate: current ? lookup : ({ status: "loading" } as const), retry: () => setAttempt((n) => n + 1) };
}

const MANUAL_REASON = {
  stale: "The Bank of Ghana rate we have is out of date.",
  unavailable: "We don’t have a Bank of Ghana rate for this period.",
  error: "We couldn’t load the Bank of Ghana rate.",
};

export function TbillCalculator() {
  const [principal, setPrincipal] = useState("");
  const [tenor, setTenor] = useState("91");
  const [typedRate, setTypedRate] = useState("");
  const { rate, retry } = useTbillRate(tenor);

  const amount = parseCediAmount(principal);
  const manualRate = parsePercent(typedRate);
  const percent = rate.status === "fresh" ? rate.annualRatePercent : rate.status === "loading" ? null : manualRate;
  const fraction = percent === null ? null : annualRateFractionFromPercent(percent);
  const result = amount && fraction !== null
    ? calculateTbillProjection({ principal: amount, annualRate: fraction, tenorDays: Number(tenor) })
    : null;

  return (
    <CalculatorScreen
      title="Treasury bills"
      intro="See what a T-bill could pay when it matures."
      note="A simple-interest estimate over a 365-day year. It is not a quote or a promise, and it leaves out fees, taxes and how the auction sets the price."
    >
      <CalcField label="Amount to invest (₵)" value={principal} onChange={setPrincipal} error={errorFor(principal, amount, AMOUNT_ERROR)} />
      <CalcChoice
        label="How long for?"
        value={tenor}
        onChange={(next) => { setTypedRate(""); setTenor(next); }}
        options={TBILL_TENORS_DAYS.map((days) => ({ value: String(days), label: `${days} days` }))}
      />
      {rate.status === "loading" ? (
        <Text accessibilityLiveRegion="polite" style={projectStyles.small}>Loading the Bank of Ghana rate…</Text>
      ) : rate.status === "fresh" ? (
        <View>
          <Text accessibilityLiveRegion="polite" style={projectStyles.body}>
            Rate: {rate.annualRatePercent}% a year, issued {longDate(rate.issueDate)}
          </Text>
          <SourceLink source={{ label: "Bank of Ghana T-bill rates", url: rate.sourceUrl }} />
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <View>
            <Text accessibilityLiveRegion="polite" style={projectStyles.body}>{MANUAL_REASON[rate.status]} Enter the current one below.</Text>
            {rate.status === "error" ? (
              <Pressable accessibilityRole="button" onPress={retry} style={projectStyles.linkRow}>
                <Text style={projectStyles.link}>Try again</Text>
              </Pressable>
            ) : null}
            <SourceLink source={{ label: "Bank of Ghana T-bill rates", url: "https://www.bog.gov.gh" }} />
          </View>
          <CalcField label="Interest rate for a year (%)" value={typedRate} onChange={setTypedRate} error={errorFor(typedRate, manualRate, "Enter a rate from 0 to 100.")} />
        </View>
      )}
      {result ? (
        <CalcResult
          label="You get back"
          value={money(result.maturityAmount)}
          rows={[{ label: "Interest earned", value: money(result.interestEarned) }]}
        />
      ) : null}
    </CalculatorScreen>
  );
}
