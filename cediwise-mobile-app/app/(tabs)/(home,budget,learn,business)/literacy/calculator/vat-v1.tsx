import { estimateVat, parseCediAmount } from "@/calculators/literacy-extras";
import { AMOUNT_ERROR, CalcField, CalcResult, CalculatorScreen, errorFor } from "@/components/features/literacy/calculators/CalculatorParts";
import { money } from "@/utils/calculatorInput";
import { useState } from "react";

const RESULT_LABEL = { payable: "VAT and levies to pay", "input-credit": "Credit from your purchases", zero: "VAT and levies to pay" };

export default function VatCalculatorScreen() {
  const [sales, setSales] = useState("");
  const [purchases, setPurchases] = useState("");
  const salesValue = parseCediAmount(sales);
  const purchaseValue = purchases.trim() === "" ? 0 : parseCediAmount(purchases);
  const result = salesValue === null || purchaseValue === null ? null : estimateVat({ taxableSales: salesValue, eligiblePurchases: purchaseValue });

  return (
    <CalculatorScreen
      title="VAT estimate"
      intro="Estimate the VAT and levies on your sales for a period."
      note="This assumes everything you enter is taxed at the standard combined rate of 20% (15% VAT, 2.5% NHIL and 2.5% GETFund). It does not decide what is exempt or how to file, and a credit is not always paid out in cash. Confirm your position with GRA or a tax professional."
    >
      <CalcField label="Sales before tax (₵)" value={sales} onChange={setSales} error={errorFor(sales, salesValue, AMOUNT_ERROR)} />
      <CalcField label="Purchases you can claim for, before tax (₵)" value={purchases} onChange={setPurchases} error={errorFor(purchases, purchaseValue, AMOUNT_ERROR)} />
      {result ? (
        <CalcResult
          label={RESULT_LABEL[result.status]}
          value={money(Math.abs(result.net))}
          rows={[
            { label: "On your sales (20%)", value: money(result.outputTotal) },
            { label: "On your purchases (20%)", value: money(result.inputTotal) },
          ]}
        />
      ) : null}
    </CalculatorScreen>
  );
}
