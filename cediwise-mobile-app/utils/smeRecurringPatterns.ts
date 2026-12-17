import type { PaymentMethod, SMETransaction, TransactionType } from "@/types/sme";

/** A purchase or sale the business logs again and again, found from its own ledger. */
export type RecurringPattern = {
  key: string;
  type: TransactionType;
  description: string;
  category: string;
  count: number;
  cadence: "weekly" | "monthly";
  /** Days the count covers: 60 for weekly, 100 for monthly. */
  windowDays: number;
  medianAmount: number;
  lastDate: string;
  lastPaymentMethod: PaymentMethod | null;
};

/** Dismissed pattern keys mapped to the last day (YYYY-MM-DD) they stay hidden. */
export type DismissedPatterns = Record<string, string>;

/** Weekly patterns are judged on the last 60 days. Monthly needs three entries, so it looks back 100 days. */
export const PATTERN_WINDOW_DAYS = 60;
export const MONTHLY_WINDOW_DAYS = 100;
export const PATTERN_MIN_COUNT = 3;
const AMOUNT_TOLERANCE = 0.2;
const WEEKLY_GAP = { min: 5, max: 9 };
const MONTHLY_GAP = { min: 27, max: 33 };

const DAY_MS = 86_400_000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function normaliseDescription(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function toDayNumber(ymd: string): number | null {
  if (!YMD.test(ymd)) return null;
  const ms = Date.parse(`${ymd}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / DAY_MS) : null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The first pattern that fits this screen: the same kind of entry, and not the one already being entered. */
export function selectPattern(
  patterns: RecurringPattern[],
  options: { type?: TransactionType; excludeDescription?: string } = {},
): RecurringPattern | null {
  const excluded = options.excludeDescription ? normaliseDescription(options.excludeDescription) : "";
  return (
    patterns.find(
      (p) =>
        (!options.type || p.type === options.type) &&
        (!excluded || normaliseDescription(p.description) !== excluded),
    ) ?? null
  );
}

/** YYYY-MM-DD for `days` after `ymd`. Returns null for an invalid date. */
export function addDays(ymd: string, days: number): string | null {
  const day = toDayNumber(ymd);
  if (day === null) return null;
  return new Date((day + days) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Finds recurring entries in the ledger. Pure: same inputs, same output.
 * Rule: at least PATTERN_MIN_COUNT entries with the same type and normalised
 * description in the last PATTERN_WINDOW_DAYS days; every amount within 20% of
 * the median; and a regular gap (about weekly or about monthly).
 * Ranked by count, then most recent. Dismissed keys are skipped until their day passes.
 */
export function detectRecurringPatterns(
  transactions: SMETransaction[],
  today: string,
  dismissed: DismissedPatterns = {},
): RecurringPattern[] {
  const todayDay = toDayNumber(today);
  if (todayDay === null) return [];
  const monthlyStart = todayDay - MONTHLY_WINDOW_DAYS;

  const groups = new Map<string, { day: number; row: SMETransaction }[]>();
  for (const t of transactions) {
    const amount = Number(t.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const day = toDayNumber(t.transactionDate);
    if (day === null || day > todayDay || day <= monthlyStart) continue;
    const description = normaliseDescription(String(t.description ?? ""));
    if (!description) continue;
    const key = `${t.type}:${description}`;
    const list = groups.get(key) ?? [];
    list.push({ day, row: t });
    groups.set(key, list);
  }

  const patterns: RecurringPattern[] = [];
  for (const [key, entries] of groups) {
    const expiry = dismissed[key];
    if (expiry && expiry >= today) continue;

    // Weekly: judged on the last 60 days. Monthly: judged on the last 100 days.
    const weeklyRows = entries.filter((e) => e.day > todayDay - PATTERN_WINDOW_DAYS);
    const candidates: { rows: typeof entries; cadence: "weekly" | "monthly"; windowDays: number }[] = [
      { rows: weeklyRows, cadence: "weekly", windowDays: PATTERN_WINDOW_DAYS },
      { rows: entries, cadence: "monthly", windowDays: MONTHLY_WINDOW_DAYS },
    ];
    let chosen: (typeof candidates)[number] | null = null;
    for (const candidate of candidates) {
      const { rows } = candidate;
      if (rows.length < PATTERN_MIN_COUNT) continue;
      const amounts = rows.map((e) => Number(e.row.amount));
      const med = median(amounts);
      if (!amounts.every((a) => Math.abs(a - med) <= AMOUNT_TOLERANCE * med)) continue;
      // Every gap must fit the cadence, so one long break disqualifies the pattern.
      const days = rows.map((e) => e.day).sort((a, b) => a - b);
      const gaps = days.slice(1).map((d, i) => d - days[i]);
      const fits = (range: { min: number; max: number }) => gaps.every((g) => g >= range.min && g <= range.max);
      const matches = candidate.cadence === "weekly" ? fits(WEEKLY_GAP) : fits(MONTHLY_GAP);
      if (!matches) continue;
      chosen = candidate;
      break;
    }
    if (!chosen) continue;
    const chosenRows = chosen.rows;

    const sorted = [...chosenRows].sort((a, b) => a.day - b.day);
    const latest = sorted[sorted.length - 1].row;
    const med = median(chosenRows.map((e) => Number(e.row.amount)));
    patterns.push({
      key,
      type: latest.type,
      description: String(latest.description).trim(),
      category: latest.category,
      count: chosenRows.length,
      cadence: chosen.cadence,
      windowDays: chosen.windowDays,
      medianAmount: Math.round(med * 100) / 100,
      lastDate: latest.transactionDate,
      lastPaymentMethod: latest.paymentMethod ?? null,
    });
  }

  return patterns.sort((a, b) =>
    b.count - a.count ||
    (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : 0) ||
    (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
}
