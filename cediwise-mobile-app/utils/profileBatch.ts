/**
 * Batches profile-row reads that arrive within one short window for the same
 * user into one query selecting the union of their columns. Nothing is kept
 * after the window closes, so writes are never served stale.
 */
type Waiter = { fields: string[]; resolve: (row: Record<string, unknown> | null) => void; reject: (e: unknown) => void };
type Batch = { waiters: Waiter[]; timer: ReturnType<typeof setTimeout> };

export function createProfileBatcher(
  fetchRow: (userId: string, fields: string[]) => Promise<Record<string, unknown> | null>,
  windowMs = 10,
): (userId: string, fields: string[]) => Promise<Record<string, unknown> | null> {
  const batches = new Map<string, Batch>();

  const flush = async (userId: string, batch: Batch) => {
    batches.delete(userId);
    const union = [...new Set(batch.waiters.flatMap((w) => w.fields))];
    try {
      const row = await fetchRow(userId, union);
      for (const w of batch.waiters) {
        if (!row) { w.resolve(null); continue; }
        const picked: Record<string, unknown> = {};
        for (const f of w.fields) if (f in row) picked[f] = row[f];
        w.resolve(picked);
      }
    } catch (error) {
      for (const w of batch.waiters) w.reject(error);
    }
  };

  return (userId, fields) =>
    new Promise((resolve, reject) => {
      let batch = batches.get(userId);
      if (!batch) {
        const created: Batch = { waiters: [], timer: setTimeout(() => void flush(userId, created), windowMs) };
        batches.set(userId, created);
        batch = created;
      }
      batch.waiters.push({ fields, resolve, reject });
    });
}
