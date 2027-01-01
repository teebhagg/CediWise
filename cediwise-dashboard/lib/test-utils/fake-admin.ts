type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

/** Minimal in-memory stand-in for the Supabase queries the messaging actions use. */
export function createFakeAdmin(tables: Record<string, Row[]> = {}, extra: Record<string, unknown> = {}) {
  let nextId = 0;

  function from(table: string) {
    const rows = (tables[table] ??= []);
    const filters: Filter[] = [];
    let mode: "select" | "insert" | "update" = "select";
    let inserted: Row[] = [];
    let patch: Row = {};
    let head = false;
    let window: [number, number] | null = null;

    const run = () => {
      if (mode === "insert") return { data: inserted, error: null, count: inserted.length };
      const matched = rows.filter((row) => filters.every((filter) => filter(row)));
      if (mode === "update") matched.forEach((row) => Object.assign(row, patch));
      const data = window ? matched.slice(window[0], window[1] + 1) : matched;
      return { data: head ? null : data.map((row) => ({ ...row })), error: null, count: matched.length };
    };
    const single = async () => ({ data: (run().data ?? [])[0] ?? null, error: null });
    const builder = {
      select(_columns?: string, options?: { head?: boolean }) { head = !!options?.head; return builder; },
      insert(value: Row | Row[]) {
        mode = "insert";
        inserted = (Array.isArray(value) ? value : [value])
          .map((row) => ({ id: `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`, ...row }));
        rows.push(...inserted);
        return builder;
      },
      update(value: Row) { mode = "update"; patch = value; return builder; },
      eq(column: string, value: unknown) { filters.push((row) => row[column] === value); return builder; },
      in(column: string, values: unknown[]) { filters.push((row) => values.includes(row[column])); return builder; },
      /** Supports only the "retry failed" condition; its cutoff is the last value. */
      or(condition: string) {
        const cutoff = condition.split("created_at.gt.")[1].replace(/\)$/, "");
        filters.push((row) => row.error_code !== "provider_failed" &&
          (row.error_code !== "outcome_unknown" || String(row.created_at) > cutoff));
        return builder;
      },
      order() { return builder; },
      limit(count: number) { window = [0, count - 1]; return builder; },
      range(start: number, end: number) { window = [start, end]; return builder; },
      maybeSingle: single,
      single,
      then<T>(resolve: (value: ReturnType<typeof run>) => T) { return Promise.resolve(run()).then(resolve); },
    };
    return builder;
  }

  return { from, tables, ...extra };
}
