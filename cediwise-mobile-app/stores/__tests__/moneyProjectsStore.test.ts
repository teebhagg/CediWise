import AsyncStorage from "@react-native-async-storage/async-storage";

type Reply = { data?: unknown; error: { code: string; message: string } | null };
const upserts: Record<string, unknown>[] = [];
let mockUpsertReply: Reply = { error: null };
/** Used first, one for each write. */
let mockUpsertReplies: Reply[] = [];
let mockRows: Record<string, Reply> = {};
let mockSession = "user-a";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
jest.mock("@/utils/supabase", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: mockSession } } }, error: null }) },
    from: (table: string) => {
      let after = "";
      let limit = 1000; // The API never returns more than this.
      const answer = (): Reply => {
        const reply = mockRows[table] ?? { data: [], error: null };
        if (!Array.isArray(reply.data)) return reply;
        const rows = (reply.data as { id: string }[]).filter(({ id }) => id > after);
        return { ...reply, data: rows.slice(0, limit) };
      };
      const query: Record<string, unknown> = {
        gt: (_column: string, id: string) => { after = id; return query; },
        limit: (count: number) => { limit = Math.min(limit, count); return query; },
        upsert: async (row: Record<string, unknown>) => { upserts.push(row); return mockUpsertReplies.shift() ?? mockUpsertReply; },
        then: (done: (reply: Reply) => unknown, fail: (e: unknown) => unknown) =>
          Promise.resolve(answer()).then(done, fail),
      };
      for (const name of ["select", "eq", "gte", "or", "order"]) query[name] = () => query;
      return query;
    },
  },
}));

import { clearMoneyProjectsForDeletedAccount, useMoneyProjectsStore, type RentProject } from "../moneyProjectsStore";
import { loadOutboxQueue } from "@/utils/offlineOutbox";

const OFFLINE: Reply = { data: null, error: { code: "", message: "Network request failed" } };
const project = (over: Partial<RentProject> = {}): RentProject => ({
  id: "10000000-0000-4000-8000-000000000001", status: "active", monthlyRent: 500, advanceMonths: 6, savedBefore: 600,
  dueDate: "2027-09-10", startedAt: "2027-01-10T09:00:00.000Z", budgetLinkedAt: null, skippedCycleStart: null, ...over,
});
const store = () => useMoneyProjectsStore.getState();
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(async () => {
  await store().init(null);
  await AsyncStorage.clear();
  upserts.length = 0;
  mockUpsertReply = { error: null };
  mockUpsertReplies = [];
  mockRows = {};
  mockSession = "user-a";
});

it("keeps a project made offline, across a restart, and sends only its latest version", async () => {
  mockUpsertReply = OFFLINE;
  mockRows = { money_projects: OFFLINE };
  await store().init("user-a");
  await store().save(project());
  await store().save(project({ skippedCycleStart: "2027-01-01" }));
  await settle();
  await store().init(null);
  await store().init("user-a");
  expect(store()).toMatchObject({ ready: true, loadFailed: true, project: { skippedCycleStart: "2027-01-01" } });
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(1);

  upserts.length = 0;
  mockUpsertReply = { error: null };
  mockRows = {};
  await store().refresh();
  expect(upserts).toHaveLength(1);
  expect(upserts[0]).toMatchObject({ user_id: "user-a", kind: "rent_advance", skipped_cycle_start: "2027-01-01" });
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(0);
});

it("never shows one account's project to another", async () => {
  mockRows = { money_projects: OFFLINE };
  await store().init("user-a");
  await store().save(project());
  mockSession = "user-b";
  await store().init("user-b");
  expect(store()).toMatchObject({ project: null, ready: false, loadFailed: true });
});

it("does not call a failed first read 'no project'", async () => {
  mockRows = { money_projects: OFFLINE };
  await store().init("user-a");
  expect(store()).toMatchObject({ project: null, ready: false, loadFailed: true });
});

it("keeps a new project until the end of the last one has reached the server", async () => {
  const next = project({ id: "20000000-0000-4000-8000-000000000002", startedAt: "2027-01-20T09:00:00.000Z" });
  mockUpsertReply = OFFLINE;
  mockRows = { money_projects: OFFLINE };
  await store().init("user-a");
  await store().save(project({ status: "stopped" }));
  await store().save(next);
  await settle();

  // The connection fails once more, then works. The server still has the old project as active.
  upserts.length = 0;
  mockUpsertReplies = [OFFLINE];
  mockUpsertReply = { error: { code: "23505", message: "duplicate" } };
  await store().refresh();
  expect(upserts.map(({ status }) => status)).toEqual(["stopped"]);
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(2);

  upserts.length = 0;
  mockUpsertReply = { error: null };
  await store().refresh();
  expect(upserts.map(({ status }) => status)).toEqual(["stopped", "active"]);
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(0);
});

it("gives way to the project already started on another phone", async () => {
  mockUpsertReply = { error: { code: "23505", message: "duplicate" } };
  mockRows = { money_projects: { data: [{
    id: "20000000-0000-4000-8000-000000000002", status: "active", monthly_rent: 700, advance_months: 6, saved_before: 0,
    due_date: "2027-10-10", started_at: "2027-01-09T09:00:00Z", budget_linked_at: null, skipped_cycle_start: null,
  }], error: null } };
  await store().init("user-a");
  await store().save(project());
  await settle();
  expect(store().project?.monthlyRent).toBe(700);
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(0);
});

it("reads older entries, and clears everything for a deleted account", async () => {
  await store().init("user-a");
  mockRows = {
    money_projects: { data: [{ id: "p", status: "active", monthly_rent: 500, advance_months: 6, saved_before: 0, due_date: "2027-09-10", started_at: "2027-01-10T09:00:00Z" }], error: null },
    budget_transactions: { data: [{ id: "t", amount: "300.00", cycle_id: "c", occurred_at: "2027-01-12T09:00:00Z" }], error: null },
  };
  await store().refresh();
  expect(store().entries).toEqual([{ id: "t", amount: 300, cycleId: "c", occurredAt: "2027-01-12T09:00:00Z" }]);
  await clearMoneyProjectsForDeletedAccount("user-a");
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.includes("money_project"))).toEqual([]);
});

it.each([500, 1_000, 2_345])("reads all %i rent entries, past the API's row limit", async (count) => {
  await store().init("user-a");
  mockRows = {
    money_projects: { data: [{ id: "p", status: "active", monthly_rent: 500, advance_months: 6, saved_before: 0, due_date: "2027-09-10", started_at: "2027-01-10T09:00:00Z" }], error: null },
    budget_transactions: { data: Array.from({ length: count }, (_, index) => ({
      id: String(index).padStart(6, "0"), amount: "2.00", cycle_id: "c", occurred_at: "2027-01-12T09:00:00Z",
    })), error: null },
  };
  await store().refresh();
  expect(new Set(store().entries.map(({ id }) => id)).size).toBe(count);
  expect(store().entries).toHaveLength(count);
});

it("keeps the same refresh function after new data arrives, so a screen can refresh on focus without looping", async () => {
  const { refresh } = store();
  await store().init("user-a");
  const { entries } = store();
  await refresh();
  expect(store().entries).not.toBe(entries);
  expect(store().refresh).toBe(refresh);
});
