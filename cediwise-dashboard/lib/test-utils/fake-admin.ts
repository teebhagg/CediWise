type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

/** Splits on commas that are not inside brackets. */
const splitConditions = (text: string) => text.match(/(?:[^,()]|\([^()]*(?:\([^()]*\)[^()]*)*\))+/g) ?? [];

/** The few PostgREST conditions the actions use. Anything else fails the test, so a changed query is noticed. */
function parseCondition(text: string): Filter {
  const all = /^and\((.*)\)$/.exec(text);
  if (all) {
    const predicates = splitConditions(all[1]).map(parseCondition);
    return (row) => predicates.every((matches) => matches(row));
  }
  const [, column, operator, value] = /^(\w+)\.(is|eq|gt|not\.in)\.(.+)$/.exec(text) ?? [];
  if (operator === "is" && value === "null") return (row) => row[column] == null;
  if (operator === "eq") return (row) => row[column] === value;
  if (operator === "gt") return (row) => row[column] != null && String(row[column]) > value;
  // As in SQL, a missing value is neither in nor out of the list.
  if (operator === "not.in") return (row) => row[column] != null && !value.slice(1, -1).split(",").includes(String(row[column]));
  throw new Error(`Unsupported condition: ${text}`);
}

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
      neq(column: string, value: unknown) { filters.push((row) => row[column] !== value); return builder; },
      in(column: string, values: unknown[]) { filters.push((row) => values.includes(row[column])); return builder; },
      or(condition: string) {
        const predicates = splitConditions(condition).map(parseCondition);
        filters.push((row) => predicates.some((matches) => matches(row)));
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

  /** The campaign recounts. Tests pass their own `rpc` for anything else. */
  async function rpc(name: string, { p_campaign_id }: { p_campaign_id?: string } = {}) {
    if (name === "stop_email_campaign") {
      const pending = (tables.email_recipients ?? []).filter((row) => row.campaign_id === p_campaign_id && row.delivery_status === "queued");
      pending.forEach((row) => Object.assign(row, { delivery_status: "suppressed", error_code: "stopped" }));
      return { data: pending.length, error: null };
    }
    const kind = /^refresh_(email|sms)_campaign_totals$/.exec(name)?.[1];
    if (!kind) throw new Error(`Unsupported function: ${name}`);
    const count = (...statuses: string[]) => (tables[`${kind}_recipients`] ?? [])
      .filter((row) => row.campaign_id === p_campaign_id && statuses.includes(String(row.delivery_status))).length;
    return { data: { remaining: count("queued"), sent: count("sent"), failed: count("failed", "bounced", "complained") }, error: null };
  }

  return { from, tables, rpc, ...extra };
}
