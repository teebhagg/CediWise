/**
 * A1.2 boundary cases for the full budget ledger. The RPC is simulated as a
 * keyset server (occurred_at desc, id desc) so the public API layer is exercised
 * end to end: every row must appear exactly once, at 0/499/500/501/1000 rows.
 */
jest.mock("../supabase", () => ({ supabase: { rpc: jest.fn() } }));

import { supabase } from "../supabase";
import { readBudgetHistoryPage, type BudgetHistoryPageArgs } from "../budgetHistoryApi";

const rpc = supabase!.rpc as jest.Mock;
const USER = "11111111-1111-4111-8111-111111111111";
const CYCLE = "22222222-2222-4222-8222-222222222222";
const WINDOW_START = "2026-01-01T00:00:00.000Z";
const WINDOW_END = "2027-01-01T00:00:00.000Z";

type Row = { id: string; occurred_at: string; note: string | null };

function uuidFor(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

/** Rows with distinct, deliberately tied timestamps every 3 rows so id ordering matters. */
function buildLedger(count: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < count; i += 1) {
    const minute = Math.floor(i / 3);
    rows.push({
      id: uuidFor(i + 1),
      occurred_at: new Date(Date.UTC(2026, 3, 1, 0, minute)).toISOString(),
      note: i === 700 ? "needle-beyond-500" : null,
    });
  }
  return rows;
}

function serverPage(ledger: Row[], args: Record<string, unknown>) {
  const pageSize = Number(args.p_page_size);
  const search = args.p_search as string | null;
  const cursorAt = args.p_cursor_occurred_at as string | null;
  const cursorId = args.p_cursor_id as string | null;
  const ordered = [...ledger].sort((a, b) =>
    a.occurred_at === b.occurred_at ? (a.id < b.id ? 1 : -1) : a.occurred_at < b.occurred_at ? 1 : -1,
  );
  const filtered = ordered.filter((row) => {
    if (search && !(row.note ?? "").includes(search)) return false;
    if (cursorAt && cursorId) {
      return row.occurred_at < cursorAt || (row.occurred_at === cursorAt && row.id < cursorId);
    }
    return true;
  });
  const slice = filtered.slice(0, pageSize);
  const hasMore = filtered.length > pageSize;
  const last = slice[slice.length - 1];
  return {
    revision: 7,
    rows: slice.map((row) => ({
      id: row.id, user_id: USER, cycle_id: CYCLE, bucket: "needs", category_id: null, amount: 5,
      occurred_at: row.occurred_at, source: "manual", debt_id: null, created_at: row.occurred_at, note: row.note,
    })),
    has_more: hasMore,
    next_cursor: hasMore && last ? { occurred_at: last.occurred_at, id: last.id } : null,
  };
}

function baseArgs(overrides: Partial<BudgetHistoryPageArgs> = {}): BudgetHistoryPageArgs {
  return {
    expectedRevision: "7",
    cursor: null,
    search: null,
    bucket: null,
    cycleId: CYCLE,
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
    monthStart: null,
    monthEnd: null,
    timeZone: "UTC",
    pageSize: 500,
    ...overrides,
  };
}

async function readWholeLedger(args: Partial<BudgetHistoryPageArgs> = {}): Promise<string[]> {
  const ids: string[] = [];
  let cursor: BudgetHistoryPageArgs["cursor"] = null;
  for (let guard = 0; guard < 50; guard += 1) {
    const page = await readBudgetHistoryPage(baseArgs({ ...args, cursor }));
    ids.push(...page.rows.map((row) => row.id));
    if (!page.hasMore) return ids;
    cursor = page.nextCursor;
  }
  throw new Error("paging did not terminate");
}

describe("budget history full-ledger boundaries (A1.2)", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockImplementation(async (_name: string, params: Record<string, unknown>) => ({
      data: serverPage(currentLedger, params),
      error: null,
    }));
  });

  let currentLedger: Row[] = [];

  it.each([0, 499, 500, 501, 1000])("returns every row exactly once at %i rows", async (count) => {
    currentLedger = buildLedger(count);
    const ids = await readWholeLedger();
    expect(ids).toHaveLength(count);
    expect(new Set(ids).size).toBe(count);
    expect([...ids].sort()).toEqual(currentLedger.map((row) => row.id).sort());
  });

  it("finds a match that sits beyond the first 500 rows", async () => {
    currentLedger = buildLedger(1000);
    const ids = await readWholeLedger({ search: "needle-beyond-500" });
    expect(ids).toEqual([uuidFor(701)]);
  });
});
