import AsyncStorage from "@react-native-async-storage/async-storage";

import type { DismissedPatterns } from "@/utils/smeRecurringPatterns";
import { addDays } from "@/utils/smeRecurringPatterns";

export const DISMISS_DAYS = 30;
const STORAGE_KEY = "sme_suggestion_dismissals";
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Keeps only well-formed entries; anything else in storage is ignored. */
export function sanitiseDismissals(raw: unknown): DismissedPatterns {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: DismissedPatterns = {};
  for (const [key, until] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof until === "string" && YMD.test(until) && key.length > 0) out[key] = until;
  }
  return out;
}

export async function loadDismissals(): Promise<DismissedPatterns> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored ? sanitiseDismissals(JSON.parse(stored)) : {};
  } catch {
    return {};
  }
}

/** Hides `key` until DISMISS_DAYS after `today`. Returns the updated map; storage errors are swallowed. */
export async function dismissPattern(
  current: DismissedPatterns,
  key: string,
  today: string,
): Promise<DismissedPatterns> {
  const until = addDays(today, DISMISS_DAYS);
  if (!until) return current;
  const next = { ...current, [key]: until };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The card stays hidden for this session even if the write fails.
  }
  return next;
}
