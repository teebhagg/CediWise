export interface PageCursor {
  value: string;
  id: string;
}

export type CursorDateColumn = "occurred_at" | "transaction_date";

/** Build a PostgREST OR filter from constrained server-returned date and UUID fields. */
export function buildCursorFilter(
  column: CursorDateColumn,
  cursor: PageCursor,
): string {
  const datePattern = column === "transaction_date"
    ? /^\d{4}-\d{2}-\d{2}$/
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!datePattern.test(cursor.value) || !uuidPattern.test(cursor.id)) {
    throw new TypeError("Invalid server cursor; refusing an unsafe history filter.");
  }
  return `${column}.lt.${cursor.value},and(${column}.eq.${cursor.value},id.gt.${cursor.id})`;
}

interface PageResult<T> {
  data: T[] | null;
  error: unknown | null;
}

/**
 * Read a stable, ordered result set in bounded requests. `getCursor` must return
 * the final row's primary sort value and a unique, consistently ordered ID.
 */
export async function fetchAllCursorPages<T>(options: {
  pageSize?: number;
  fetchPage: (cursor: PageCursor | undefined, pageSize: number) => Promise<PageResult<T>>;
  getCursor: (row: T) => PageCursor;
}): Promise<T[]> {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? 500));
  const rows: T[] = [];
  let cursor: PageCursor | undefined;

  while (true) {
    const page = await options.fetchPage(cursor, pageSize);
    if (page.error) throw page.error;

    const pageRows = page.data ?? [];
    if (pageRows.length === 0) return rows;

    rows.push(...pageRows);
    if (pageRows.length < pageSize) return rows;

    const nextCursor = options.getCursor(pageRows[pageRows.length - 1]);
    if (
      !nextCursor.value ||
      !nextCursor.id ||
      (cursor?.value === nextCursor.value && cursor.id === nextCursor.id)
    ) {
      throw new Error("Cursor pagination did not advance; refusing an incomplete history.");
    }
    cursor = nextCursor;
  }
}
