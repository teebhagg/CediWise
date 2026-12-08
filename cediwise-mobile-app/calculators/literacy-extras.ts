const VAT_RATE = 0.15;
const NHIL_RATE = 0.025;
const GETFUND_RATE = 0.025;
const MAX_CEDI_AMOUNT = 1_000_000_000;
const MAX_CEDI_CENTS = MAX_CEDI_AMOUNT * 100;

function cents(value: number): number | null {
  const rounded = Math.round((value + Number.EPSILON) * 100);
  return Number.isFinite(rounded) && Number.isSafeInteger(rounded) ? rounded : null;
}

function taxLine(baseCents: number, rate: number): number {
  const [numerator, denominator] = rate === VAT_RATE ? [3, 20] : [1, 40];
  const product = baseCents * numerator;
  const whole = Math.floor(product / denominator);
  const remainder = product % denominator;
  return whole + (remainder * 2 >= denominator ? 1 : 0);
}

const DECIMAL_AMOUNT = /^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?|\.\d{1,2})$/;

export function parseCediAmount(value: string): number | null {
  const normalized = value.trim();
  if (!normalized || !DECIMAL_AMOUNT.test(normalized)) return null;
  const parsed = Number(normalized.replace(/,/g, ""));
  const parsedCents = cents(parsed);
  return parsedCents === null || parsed < 0 || parsed > MAX_CEDI_AMOUNT ? null : parsedCents / 100;
}

export function parseShareCount(value: string): number | null {
  const normalized = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(normalized)) return null;
  const parsed = Number(normalized.replace(/,/g, ""));
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export type VatEstimate = {
  outputVat: number;
  outputNhil: number;
  outputGetfund: number;
  outputTotal: number;
  inputVat: number;
  inputNhil: number;
  inputGetfund: number;
  inputTotal: number;
  net: number;
  status: "payable" | "input-credit" | "zero";
};

export function estimateVat(input: { taxableSales: number; eligiblePurchases: number }): VatEstimate | null {
  const { taxableSales, eligiblePurchases } = input;
  if (![taxableSales, eligiblePurchases].every((value) => Number.isFinite(value) && value >= 0 && value <= MAX_CEDI_AMOUNT)) return null;
  // The one-billion-cedi input ceiling keeps these rounded pesewa values exact.
  const salesCents = Math.round((taxableSales + Number.EPSILON) * 100);
  const purchaseCents = Math.round((eligiblePurchases + Number.EPSILON) * 100);

  const outputVatCents = taxLine(salesCents, VAT_RATE);
  const outputNhilCents = taxLine(salesCents, NHIL_RATE);
  const outputGetfundCents = taxLine(salesCents, GETFUND_RATE);
  const inputVatCents = taxLine(purchaseCents, VAT_RATE);
  const inputNhilCents = taxLine(purchaseCents, NHIL_RATE);
  const inputGetfundCents = taxLine(purchaseCents, GETFUND_RATE);
  const outputTotalCents = outputVatCents + outputNhilCents + outputGetfundCents;
  const inputTotalCents = inputVatCents + inputNhilCents + inputGetfundCents;
  const netCents = outputTotalCents - inputTotalCents;
  const outputTotal = outputTotalCents / 100;
  const inputTotal = inputTotalCents / 100;
  const net = netCents / 100;

  return {
    outputVat: outputVatCents / 100, outputNhil: outputNhilCents / 100, outputGetfund: outputGetfundCents / 100, outputTotal,
    inputVat: inputVatCents / 100, inputNhil: inputNhilCents / 100, inputGetfund: inputGetfundCents / 100, inputTotal, net,
    status: net > 0 ? "payable" : net < 0 ? "input-credit" : "zero",
  };
}

export type ShareReturnEstimate = {
  purchaseCost: number;
  saleProceeds: number;
  dividends: number;
  grossGain: number;
  returnPercent: number;
};

export function estimateShareReturn(input: {
  shares: number;
  purchasePricePerShare: number;
  salePricePerShare: number;
  dividendPerShare: number;
}): ShareReturnEstimate | null {
  const { shares, purchasePricePerShare, salePricePerShare, dividendPerShare } = input;
  if (!Number.isSafeInteger(shares) || shares <= 0) return null;
  if (![purchasePricePerShare, salePricePerShare, dividendPerShare].every((value) => Number.isFinite(value) && value >= 0 && value <= MAX_CEDI_AMOUNT)) return null;
  if (purchasePricePerShare === 0) return null;

  const purchaseCostCents = cents(shares * purchasePricePerShare);
  const saleProceedsCents = cents(shares * salePricePerShare);
  const dividendsCents = cents(shares * dividendPerShare);
  if (purchaseCostCents === null || purchaseCostCents <= 0 || saleProceedsCents === null || dividendsCents === null) return null;
  if ([purchaseCostCents, saleProceedsCents, dividendsCents].some((value) => value > MAX_CEDI_CENTS)) return null;
  const grossGainCents = saleProceedsCents + dividendsCents - purchaseCostCents;
  if (!Number.isSafeInteger(grossGainCents)) return null;
  const purchaseCost = purchaseCostCents / 100;
  const saleProceeds = saleProceedsCents / 100;
  const dividends = dividendsCents / 100;
  const grossGain = grossGainCents / 100;
  const returnPercent = (grossGainCents / purchaseCostCents) * 100;
  if (!Number.isFinite(returnPercent)) return null;
  return { purchaseCost, saleProceeds, dividends, grossGain, returnPercent };
}
