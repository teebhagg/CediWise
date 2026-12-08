/**
 * T-Bill Projection Simulator
 * Projects returns for Ghana Treasury Bills. For educational purposes only.
 * Supports manual rate override when live data unavailable.
 */

export type TbillSimulatorInput = {
  principal: number;
  /** Annual interest rate (0-1). Override when live data stale. */
  annualRate: number;
  /** Tenor in days: 91, 182, or 364 */
  tenorDays: number;
};

export type TbillSimulatorResult = {
  principal: number;
  interestEarned: number;
  maturityAmount: number;
  tenorDays: number;
  annualRate: number;
};

export const TBILL_TENORS_DAYS = [91, 182, 364] as const;

export function parseTbillDecimal(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed || !/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function annualRateFractionFromPercent(value: number): number | null {
  if (!Number.isFinite(value) || value < 0 || value > 100) return null;
  return value / 100;
}

export type TbillRateRecord = {
  tenor: string;
  rate: number | string;
  source_name: string | null;
  source_url: string | null;
  issue_date: string | null;
  rate_basis: string | null;
};

export type TbillRateAssessment =
  | { status: "fresh"; annualRatePercent: number; issueDate: string; sourceUrl: string }
  | { status: "stale"; reason: "invalid" | "future" | "expired" }
  | { status: "unavailable"; reason: "missing" };

function isTbillRateRecord(record: unknown): record is TbillRateRecord {
  if (typeof record !== "object" || record === null || Array.isArray(record)) return false;
  return "tenor" in record && typeof record.tenor === "string" &&
    "rate" in record && (typeof record.rate === "number" || typeof record.rate === "string") &&
    "source_name" in record && (typeof record.source_name === "string" || record.source_name === null) &&
    "source_url" in record && (typeof record.source_url === "string" || record.source_url === null) &&
    "issue_date" in record && (typeof record.issue_date === "string" || record.issue_date === null) &&
    "rate_basis" in record && (typeof record.rate_basis === "string" || record.rate_basis === null);
}

export function isValidTbillInput(input: TbillSimulatorInput): boolean {
  return Number.isFinite(input.principal) && input.principal > 0 &&
    Number.isFinite(input.annualRate) && input.annualRate >= 0 && input.annualRate <= 1 &&
    TBILL_TENORS_DAYS.some((tenor) => tenor === input.tenorDays);
}

export function calculateTbillProjection(
  input: TbillSimulatorInput
): TbillSimulatorResult | null {
  const { principal, annualRate, tenorDays } = input;
  if (!isValidTbillInput(input)) return null;

  const fractionOfYear = tenorDays / 365;
  const interestEarned =
    Math.round(principal * annualRate * fractionOfYear * 100) / 100;
  const maturityAmount = Math.round((principal + interestEarned) * 100) / 100;

  if (!Number.isFinite(interestEarned) || !Number.isFinite(maturityAmount)) return null;

  return {
    principal,
    interestEarned,
    maturityAmount,
    tenorDays,
    annualRate,
  };
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function isOfficialBoGUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    const isRateTable = pathname === "/treasury-and-the-markets/treasury-bill-rates";
    const isAuctionResults = pathname === "/gog_auction_results" || pathname.startsWith("/gog_auction_results/");
    const filename = pathname.split("/").at(-1) ?? "";
    const isAuctionPdf = /^\/wp-content\/uploads\/\d{4}\/\d{2}\/[^/]+\.pdf$/i.test(pathname) &&
      /(gog.*tender|auctresults)/i.test(filename);
    const hasCanonicalPath = url.pathname === pathname ||
      (isRateTable && url.pathname === `${pathname}/`);
    return url.protocol === "https:" &&
      (url.hostname === "bog.gov.gh" || url.hostname === "www.bog.gov.gh") &&
      !url.username && !url.password && !url.port && !url.search && !url.hash &&
      hasCanonicalPath && (isRateTable || isAuctionResults || isAuctionPdf);
  } catch {
    return false;
  }
}

export function assessTbillRate(
  candidate: unknown,
  tenorDays: number,
  now = new Date(),
): TbillRateAssessment {
  if (candidate === null) return { status: "unavailable", reason: "missing" };
  if (!isTbillRateRecord(candidate)) return { status: "stale", reason: "invalid" };
  const record = candidate;

  const annualRatePercent = typeof record.rate === "string" && record.rate.trim() === ""
    ? Number.NaN
    : Number(record.rate);
  if (
    !TBILL_TENORS_DAYS.some((supportedTenor) => supportedTenor === tenorDays) ||
    record.tenor !== `${tenorDays}-day` ||
    !Number.isFinite(annualRatePercent) || annualRatePercent < 0 || annualRatePercent > 100 ||
    record.source_name !== "Bank of Ghana" ||
    record.rate_basis !== "interest_rate" ||
    !record.source_url || !isOfficialBoGUrl(record.source_url) ||
    !record.issue_date || !isIsoDate(record.issue_date) ||
    !Number.isFinite(now.getTime())
  ) {
    return { status: "stale", reason: "invalid" };
  }

  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const issueDate = Date.parse(`${record.issue_date}T00:00:00.000Z`);
  const ageDays = Math.floor((today - issueDate) / 86_400_000);
  if (ageDays < 0) return { status: "stale", reason: "future" };
  if (ageDays > 14) return { status: "stale", reason: "expired" };

  return {
    status: "fresh",
    annualRatePercent,
    issueDate: record.issue_date,
    sourceUrl: record.source_url,
  };
}
