import AsyncStorage from "@react-native-async-storage/async-storage";

import type { BudgetTransaction } from "@/types/budget";

const VISIT_KEY_PREFIX = "@cediwise/home-last-visit:";

export type HomeVisitSummary = { count: number; total: number };

/** Read the prior Home visit boundary for one account; corrupt or unavailable storage means no summary. */
export async function readHomeVisitBoundary(userId: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(`${VISIT_KEY_PREFIX}${userId}`);
    if (raw === null || raw.trim() === "") return null;
    const boundary = Number(raw);
    return Number.isFinite(boundary) ? boundary : null;
  } catch {
    return null;
  }
}

/** Persist the boundary without allowing optional summary storage to interrupt navigation. */
export async function writeHomeVisitBoundary(userId: string, at: number): Promise<void> {
  if (!userId || !Number.isFinite(at)) return;
  try {
    await AsyncStorage.setItem(`${VISIT_KEY_PREFIX}${userId}`, String(at));
  } catch {
    // Home's optional summary must not block navigation when storage is unavailable.
  }
}

/** Return unique, positive transactions created after the prior visit and before this visit began. */
export function summarizeTransactionsSinceHomeVisit(
  userId: string | null,
  transactions: readonly BudgetTransaction[],
  since: number | null,
  enteredAt: number,
): HomeVisitSummary | null {
  if (!userId || since === null || !Number.isFinite(since) || !Number.isFinite(enteredAt)) {
    return null;
  }

  const unique = new Map<string, number>();
  for (const transaction of transactions) {
    if (
      transaction.userId !== userId ||
      !transaction.id ||
      unique.has(transaction.id) ||
      !Number.isFinite(transaction.amount) ||
      transaction.amount <= 0
    ) {
      continue;
    }
    const createdAt = Date.parse(transaction.createdAt);
    if (Number.isFinite(createdAt) && createdAt > since && createdAt <= enteredAt) {
      unique.set(transaction.id, transaction.amount);
    }
  }

  if (unique.size === 0) return null;
  return {
    count: unique.size,
    total: [...unique.values()].reduce((sum, amount) => sum + amount, 0),
  };
}
