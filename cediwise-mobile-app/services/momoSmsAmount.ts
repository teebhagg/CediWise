const STRICT_AMOUNT = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/;
const AMOUNT_AFTER_GHS = /^\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?![A-Za-z0-9,_-]|\.\d)/i;

function amountAfterGhs(value: string): RegExpExecArray | null {
  const match = AMOUNT_AFTER_GHS.exec(value);
  if (match?.[1] && value.slice(match[0].length).startsWith(".") && !match[1].includes(".")) {
    return null;
  }
  return match;
}

export function extractGhsAmountAfter(body: string, currencyEndIndex: number): string | null {
  return amountAfterGhs(body.slice(currencyEndIndex))?.[1] ?? null;
}

/** Parse a complete Ghana cedi amount token into safe integer pesewas. */
export function parseGhsAmountToPesewas(raw: string | undefined | null): number | null {
  if (!raw || !STRICT_AMOUNT.test(raw)) return null;
  const amount = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount < 0) return null;
  const pesewas = Math.round(amount * 100);
  return Number.isSafeInteger(pesewas) ? pesewas : null;
}

/** Return the first complete amount after the first GHS marker; malformed tokens fail closed. */
export function extractFirstGhsAmount(body: string): string | null {
  const marker = /\bGHS/i.exec(body);
  if (!marker) return null;
  return extractGhsAmountAfter(body, marker.index + marker[0].length);
}

/** Reject malformed amounts anywhere in a message while allowing a literal GHS -. placeholder. */
export function hasOnlyWellFormedGhsAmounts(body: string): boolean {
  const markers = [...body.matchAll(/\bGHS/gi)];
  if (markers.length === 0) return false;

  return markers.every((marker) => {
    const afterMarker = body.slice(marker.index! + marker[0].length);
    if (/^\s*-\s*(?=$|[.,;:!?)}\]])/.test(afterMarker)) return true;
    const match = amountAfterGhs(afterMarker);
    return match != null;
  });
}
