// Lightweight UUID v4 generator.
// Prefer native crypto.randomUUID when available.

export function uuidv4(): string {
  const g: any = globalThis as any;
  const cryptoObj = g?.crypto;
  if (cryptoObj?.randomUUID) {
    return cryptoObj.randomUUID();
  }

  // Fallback RFC4122-ish v4 using Math.random.
  // Good enough for client IDs; not cryptographically secure.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function isUuid(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  // PostgreSQL's uuid type validates the canonical 8-4-4-4-12 hex shape but
  // does not require RFC version/variant marker bits. Keep this check aligned
  // with the database so deterministic UUIDs and newer UUID versions sync.
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}
