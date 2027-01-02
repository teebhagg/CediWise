import { estimateShareReturn, parseCediAmount, parseShareCount } from "@/calculators/literacy-extras";
import { AMOUNT_ERROR, CalcField, CalcResult, CalculatorScreen, errorFor } from "@/components/features/literacy/calculators/CalculatorParts";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { money } from "@/utils/calculatorInput";
import { useState } from "react";
import { Text } from "react-native";

export default function InvestmentCalculatorScreen() {
  const [shares, setShares] = useState("");
  const [buyPrice, setBuyPrice] = useState("");
  const [sellPrice, setSellPrice] = useState("");
  const [dividend, setDividend] = useState("");
  const shareCount = parseShareCount(shares);
  const buyValue = parseCediAmount(buyPrice);
  const sellValue = parseCediAmount(sellPrice);
  const dividendValue = dividend.trim() === "" ? 0 : parseCediAmount(dividend);
  const complete = shareCount !== null && buyValue !== null && buyValue > 0 && sellValue !== null && dividendValue !== null;
  const result = complete
    ? estimateShareReturn({ shares: shareCount, purchasePricePerShare: buyValue, salePricePerShare: sellValue, dividendPerShare: dividendValue })
    : null;

  return (
    <CalculatorScreen
      title="Share returns"
      intro="Work out what you made or lost on shares."
      note="This leaves out broker fees, market charges and taxes. It is not a yearly return or a prediction, so confirm prices and charges with a licensed broker."
    >
      <CalcField whole label="Number of shares" value={shares} onChange={setShares} error={errorFor(shares, shareCount, "Enter a whole number above zero.")} />
      <CalcField
        label="Price you paid for each (₵)"
        value={buyPrice}
        onChange={setBuyPrice}
        error={buyValue === 0 ? "Enter a price above zero." : errorFor(buyPrice, buyValue, AMOUNT_ERROR)}
      />
      <CalcField label="Price you sell each for (₵)" value={sellPrice} onChange={setSellPrice} error={errorFor(sellPrice, sellValue, AMOUNT_ERROR)} />
      <CalcField label="Dividends for each share (₵, optional)" value={dividend} onChange={setDividend} error={errorFor(dividend, dividendValue, AMOUNT_ERROR)} />
      {result ? (
        <CalcResult
          label={result.grossGain < 0 ? "You lost" : "You made"}
          value={money(Math.abs(result.grossGain))}
          negative={result.grossGain < 0}
          rows={[
            { label: "You paid", value: money(result.purchaseCost) },
            { label: "You sold for", value: money(result.saleProceeds) },
            { label: "Dividends", value: money(result.dividends) },
            { label: "Return", value: `${result.returnPercent < 0 ? "−" : ""}${Math.abs(result.returnPercent).toFixed(2)}%` },
          ]}
        />
      ) : complete ? (
        <Text accessibilityLiveRegion="polite" style={projectStyles.error}>Those totals are above ₵1 billion. Enter smaller amounts.</Text>
      ) : null}
    </CalculatorScreen>
  );
}
