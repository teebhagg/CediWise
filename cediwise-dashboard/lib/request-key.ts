const memory = new Map<string, string>();

/**
 * A key that stays the same while the same request is retried, even after a page
 * reload, so a lost response cannot make the server act twice. Call `clear` once
 * the request has succeeded.
 */
export async function requestKeyFor(scope: string, identity: unknown): Promise<{ key: string; clear: () => void }> {
  const text = JSON.stringify(identity);
  const memoryKey = `${scope}:${text}`;
  let key = memory.get(memoryKey) ?? crypto.randomUUID();
  let storageKey: string | null = null;
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    storageKey = `cediwise-${scope}:${hex}`;
    key = sessionStorage.getItem(storageKey) ?? key;
    sessionStorage.setItem(storageKey, key);
  } catch {
    // The key is still kept in memory when Web Crypto or session storage is unavailable.
  }
  memory.set(memoryKey, key);
  return {
    key,
    clear: () => {
      memory.delete(memoryKey);
      try {
        if (storageKey) sessionStorage.removeItem(storageKey);
      } catch {
        // Browser storage may be unavailable.
      }
    },
  };
}
