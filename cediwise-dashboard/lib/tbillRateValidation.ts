export const TBILL_RATE_TENORS = ["91-day", "182-day", "364-day"] as const;

export type TbillRateInput = {
  tenor: string;
  rate: number;
  issueDate: string;
  sourceUrl: string;
};

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function normalizeBoGRateSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    const isRateTable = pathname === "/treasury-and-the-markets/treasury-bill-rates";
    const isAuctionResults = pathname === "/gog_auction_results" || pathname.startsWith("/gog_auction_results/");
    const filename = pathname.split("/").at(-1) ?? "";
    const isAuctionPdf = /^\/wp-content\/uploads\/\d{4}\/\d{2}\/[^/]+\.pdf$/i.test(pathname) &&
      /(gog.*tender|auctresults)/i.test(filename);
    if (
      url.protocol !== "https:" ||
      (url.hostname !== "bog.gov.gh" && url.hostname !== "www.bog.gov.gh") ||
      url.username || url.password || url.port ||
      !(isRateTable || isAuctionResults || isAuctionPdf)
    ) {
      return null;
    }
    url.pathname = pathname;
    url.search = "";
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

export type TbillRateValidationResult =
  | { ok: true; value: TbillRateInput }
  | { ok: false; error: string };

export function parseTbillRateInput(
  input: unknown,
  now = new Date(),
): TbillRateValidationResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "Enter a valid T-Bill rate entry." };
  }

  if (
    !("tenor" in input) || typeof input.tenor !== "string" ||
    !("rate" in input) || typeof input.rate !== "number" ||
    !("issueDate" in input) || typeof input.issueDate !== "string" ||
    !("sourceUrl" in input) || typeof input.sourceUrl !== "string"
  ) {
    return { ok: false, error: "Enter a valid T-Bill rate entry." };
  }

  const value: TbillRateInput = {
    tenor: input.tenor.trim(),
    rate: input.rate,
    issueDate: input.issueDate.trim(),
    sourceUrl: input.sourceUrl.trim(),
  };
  if (!TBILL_RATE_TENORS.some((tenor) => tenor === value.tenor)) {
    return { ok: false, error: "Select a supported tenor: 91, 182, or 364 days." };
  }
  if (!Number.isFinite(value.rate) || value.rate < 0 || value.rate > 100) {
    return { ok: false, error: "Rate must be a finite value from 0 to 100." };
  }
  if (!isValidDate(value.issueDate)) {
    return { ok: false, error: "Enter a valid BoG issue date." };
  }
  if (!Number.isFinite(now.getTime())) {
    return { ok: false, error: "Could not validate the issue date." };
  }
  const today = now.toISOString().slice(0, 10);
  if (value.issueDate > today) {
    return { ok: false, error: "Issue date cannot be in the future." };
  }
  const sourceUrl = normalizeBoGRateSourceUrl(value.sourceUrl);
  if (!sourceUrl) {
    return { ok: false, error: "Source must be a BoG T-Bill rate table or auction result URL." };
  }
  return { ok: true, value: { ...value, sourceUrl } };
}
