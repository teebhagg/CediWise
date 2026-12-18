import AsyncStorage from "@react-native-async-storage/async-storage";

import { sanitiseDismissals } from "@/utils/smeSuggestionDismissals";
import type { DismissedPatterns } from "@/utils/smeRecurringPatterns";
import { addDays } from "@/utils/smeRecurringPatterns";

export const FINANCE_DISMISS_DAYS = 30;
const STORAGE_KEY = "finance_suggestion_dismissals";

export async function loadFinanceDismissals(): Promise<DismissedPatterns> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored ? sanitiseDismissals(JSON.parse(stored)) : {};
  } catch {
    return {};
  }
}

/** Hides suggestion `id` for FINANCE_DISMISS_DAYS. Storage errors leave the card hidden for the session. */
export async function dismissFinanceSuggestion(
  current: DismissedPatterns,
  id: string,
  today: string,
): Promise<DismissedPatterns> {
  const until = addDays(today, FINANCE_DISMISS_DAYS);
  if (!until) return current;
  const next = { ...current, [id]: until };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Hidden for this session even if the write fails.
  }
  return next;
}

/**
 * Hides `id` until `untilYmd` (inclusive). Used after the user acts on a suggestion, so it
 * is not offered again until the payment is no longer due. Storage errors leave it hidden for the session.
 */
export async function hideFinanceSuggestionUntil(
  current: DismissedPatterns,
  id: string,
  untilYmd: string,
): Promise<DismissedPatterns> {
  const next = { ...current, [id]: untilYmd };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Hidden for this session even if the write fails.
  }
  return next;
}

/** True when `id` is hidden on `today`. */
export function isDismissed(dismissed: DismissedPatterns, id: string, today: string): boolean {
  const until = dismissed[id];
  return Boolean(until && until >= today);
}
