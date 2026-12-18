import AsyncStorage from "@react-native-async-storage/async-storage";
import { log } from "./logger";

export const CORRUPT_PREFIX = "@cediwise_corrupt:";
/** Copies the user has been told about. The copies themselves stay. */
const SEEN_PREFIX = "@cediwise_corrupt_seen:";

const listeners = new Set<() => void>();

export function onUnreadableDataChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function listQuarantined(userId: string): Promise<string[]> {
  const prefix = `${CORRUPT_PREFIX}${userId}:`;
  return (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
}

async function readSeen(userId: string): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(`${SEEN_PREFIX}${userId}`)) ?? "[]");
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export async function countUnseenQuarantined(userId: string): Promise<number> {
  const [keys, seen] = await Promise.all([listQuarantined(userId), readSeen(userId)]);
  return keys.filter((key) => !seen.includes(key)).length;
}

export async function acknowledgeQuarantined(userId: string): Promise<void> {
  await AsyncStorage.setItem(`${SEEN_PREFIX}${userId}`, JSON.stringify(await listQuarantined(userId)));
  listeners.forEach((listener) => listener());
}

function failureReason(raw: string): "invalid_json" | "invalid_shape" {
  try {
    JSON.parse(raw);
    return "invalid_shape";
  } catch {
    return "invalid_json";
  }
}

/**
 * Keep a copy of a stored value that cannot be read, before the caller treats it as empty and
 * overwrites it. The key is derived from the content, so repeated reads store one copy. A failed
 * copy throws, which leaves the original in place.
 */
export async function quarantineCorruptValue(userId: string, key: string, raw: string): Promise<void> {
  let hash = 5381;
  for (let i = 0; i < raw.length; i += 1) hash = (Math.imul(hash, 33) ^ raw.charCodeAt(i)) >>> 0;
  const copyKey = `${CORRUPT_PREFIX}${userId}:${hash}-${raw.length}:${key}`;
  if ((await AsyncStorage.getItem(copyKey)) !== null) return;
  await AsyncStorage.setItem(copyKey, raw);
  // `log.error` forwards to Sentry. Store name and failure type only: the value is financial data.
  log.error("Unreadable local data", key.split(":")[0], failureReason(raw), new Error("Unreadable local data"));
  listeners.forEach((listener) => listener());
}
