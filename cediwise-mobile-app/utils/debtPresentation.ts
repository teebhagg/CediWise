export function formatDebtInterestRate(
  rate: number | null | undefined,
): string | null {
  if (rate == null || !Number.isFinite(rate)) return null;
  const formattedRate = new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rate);
  return `${formattedRate}% entered`;
}
