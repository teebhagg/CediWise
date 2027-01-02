import AsyncStorage from "@react-native-async-storage/async-storage";
import { replyText } from "@/utils/aiChatReply";
import type { BudgetGiftedMessage } from "@/components/templates/chat-v1/budget-chat-v1";

/** Chat history per user and session: memory first, then device storage. Scoped by user id. */
const PREFIX = "cediwise_ai_chat_";
const MAX_MESSAGES = 200;
const memory = new Map<string, BudgetGiftedMessage[]>();

/** Empty placeholders (a reply that never arrived) must not be restored as a permanent loading bubble. */
const hasContent = (m: BudgetGiftedMessage) => replyText(m).length > 0;

const keyFor = (userId: string, sessionId: string) => `${PREFIX}${userId}_${sessionId}`;

export function getCachedChat(userId: string, sessionId: string): BudgetGiftedMessage[] | null {
  return memory.get(keyFor(userId, sessionId)) ?? null;
}

/** Reads a saved chat from device storage once, then keeps it in memory. */
export async function loadStoredChat(userId: string, sessionId: string): Promise<BudgetGiftedMessage[] | null> {
  const key = keyFor(userId, sessionId);
  const raw = await AsyncStorage.getItem(key).catch(() => null);
  if (!raw) return null;
  try {
    const list = (JSON.parse(raw) as Array<Omit<BudgetGiftedMessage, "createdAt"> & { createdAt: string }>)
      .map((m) => ({ ...m, createdAt: new Date(m.createdAt) }) as BudgetGiftedMessage)
      .filter(hasContent);
    memory.set(key, list);
    return list;
  } catch {
    return null;
  }
}

export function saveChat(userId: string, sessionId: string, messages: BudgetGiftedMessage[]): void {
  const key = keyFor(userId, sessionId);
  const recent = messages.filter(hasContent).slice(-MAX_MESSAGES);
  memory.set(key, recent);
  const json = JSON.stringify(recent.map((m) => ({ ...m, createdAt: new Date(m.createdAt).toISOString() })));
  void AsyncStorage.setItem(key, json).catch(() => undefined);
}

/** Removes every saved chat on this device. Used when AI consent is withdrawn. */
export async function clearChatCache(): Promise<void> {
  memory.clear();
  const keys = (await AsyncStorage.getAllKeys().catch(() => [] as readonly string[])).filter((k) => k.startsWith(PREFIX));
  if (keys.length > 0) await AsyncStorage.multiRemove(keys).catch(() => undefined);
}
