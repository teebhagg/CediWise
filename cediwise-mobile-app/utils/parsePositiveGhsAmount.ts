/** Parse a positive GHS amount without accepting partial or malformed decimals. */
export function parsePositiveGhsAmount(value: string): number | null {
  const normalized = value.trim().replace(/[₵\s]/g, "");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const amount = Number(normalized.replace(/,/g, ""));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}
