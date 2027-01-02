import AsyncStorage from "@react-native-async-storage/async-storage";

type Reply = { data?: unknown; error: { code: string; message: string } | null };
const mockWrites: { op: string; row?: Record<string, unknown>; id?: unknown }[] = [];
let mockWriteReply: Reply = { error: null };
let mockRows: Reply = { data: [], error: null };
let mockMonths: Reply = { data: { revision: "1", months: [] }, error: null };
let mockSession = "user-a";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
jest.mock("@/utils/supabase", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: mockSession } } }, error: null }) },
    rpc: async () => mockMonths,
    from: () => ({
      upsert: async (row: Record<string, unknown>) => { mockWrites.push({ op: "upsert", row }); return mockWriteReply; },
      delete: () => ({ eq: (_: string, id: unknown) => ({ eq: async () => { mockWrites.push({ op: "delete", id }); return mockWriteReply; } }) }),
      select: () => ({ eq: () => ({ order: () => ({ range: async (from: number, to: number) =>
        mockRows.error ? mockRows : { data: (mockRows.data as unknown[]).slice(from, to + 1), error: null } }) }) }),
    }),
  },
}));

import { clearIncomePaymentsLocal, useIncomePaymentsStore, type IncomePayment } from "../incomePaymentsStore";
import { createOutboxMutation, enqueueOutboxMutation, loadOutboxQueue } from "@/utils/offlineOutbox";

const OFFLINE: Reply = { data: null, error: { code: "", message: "Network request failed" } };
const ID = "10000000-0000-4000-8000-000000000001";
const payment = (over: Partial<IncomePayment> = {}): IncomePayment => ({
  id: ID, kind: "payment", receivedOn: "2027-02-10", amountReceived: 800, taxWithheld: null, payer: null, note: null,
  createdAt: "2027-02-10T09:00:00.000Z", ...over,
});
const row = (id: string, amount: string) => ({
  id, kind: "payment", received_on: "2027-02-01", amount_received: amount, tax_withheld: "60.00", payer: "Ama", note: null, created_at: "2027-02-01T09:00:00Z",
});
const month = { cycle_id: "c", start_date: "2027-01-20", end_date: "2027-02-19", plan_income: 1500, used: 500, entries: 4, starts_fresh: true, carried_in_confirmed: null };
const store = () => useIncomePaymentsStore.getState();
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const online = (rows: unknown[] = []) => {
  mockWriteReply = { error: null };
  mockRows = { data: rows, error: null };
  mockMonths = { data: { revision: "1", months: [month] }, error: null };
};
const offline = () => { mockWriteReply = OFFLINE; mockRows = OFFLINE; mockMonths = OFFLINE; };

beforeEach(async () => {
  await store().init(null);
  await AsyncStorage.clear();
  mockWrites.length = 0;
  mockSession = "user-a";
  online();
});

it("keeps a payment made offline, across a restart, and sends only its latest version", async () => {
  offline();
  await store().init("user-a");
  await store().save(payment());
  await store().save(payment({ amountReceived: 850 }));
  await settle();
  await store().init(null);
  await store().init("user-a");
  expect(store()).toMatchObject({ ready: true, loadFailed: true, payments: [{ amountReceived: 850 }] });

  mockWrites.length = 0;
  online([row(ID, "850")]);
  await store().refresh();
  expect(mockWrites).toEqual([{ op: "upsert", row: expect.objectContaining({ id: ID, user_id: "user-a", amount_received: 850, received_on: "2027-02-10" }) }]);
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(0);
  expect(store().loadFailed).toBe(false);
});

it("knows its list may be missing payments until the server has sent them all", async () => {
  offline();
  await store().init("user-a");
  expect(store()).toMatchObject({ complete: false, loadFailed: true });
  // A payment saved on this phone does not make the list complete, even after a restart.
  await store().save(payment());
  await settle();
  await store().init(null);
  await store().init("user-a");
  expect(store()).toMatchObject({ ready: true, complete: false });

  online([row(ID, "800"), row("20000000-0000-4000-8000-000000000002", "300")]);
  await store().refresh();
  expect(store()).toMatchObject({ complete: true, payments: [{}, {}] });
  // Known from then on, so the balance can still be corrected offline.
  offline();
  await store().init(null);
  expect(store().complete).toBe(false);
  await store().init("user-a");
  expect(store()).toMatchObject({ complete: true, loadFailed: true });
});

it("shows unsent changes over what the server has", async () => {
  online([row(ID, "800"), row("20000000-0000-4000-8000-000000000002", "300")]);
  await store().init("user-a");
  expect(store().payments).toHaveLength(2);
  mockWriteReply = OFFLINE;
  await store().remove(ID);
  await settle();
  expect(store().payments.map((item) => item.amountReceived)).toEqual([300]);
  mockWriteReply = { error: null };
  await store().refresh();
  expect(mockWrites.at(-1)).toEqual({ op: "delete", id: ID });
});

it("reads every page and turns server months into sums the phone can redo", async () => {
  online(Array.from({ length: 1001 }, (_, i) => row(`p${i}`, "1.50")));
  await store().init("user-a");
  expect(store().payments).toHaveLength(1001);
  expect(store().payments[0]).toMatchObject({ amountReceived: 1.5, taxWithheld: 60, payer: "Ama" });
  expect(store().months).toEqual([{
    id: "c", startDate: "2027-01-20", endDate: "2027-02-19", incomeMode: "variable", incomeTarget: 1500, carriedInConfirmed: 0, used: 500, entryCount: 4,
  }]);
});

it("drops a change the server will never accept and says so", async () => {
  await store().init("user-a");
  mockWriteReply = { error: { code: "22023", message: "payment date is in the future" } };
  await store().save(payment());
  await settle();
  expect(store()).toMatchObject({ payments: [], changeRefused: true });
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(0);
});

it("holds payments back until a budget reset has reached the server", async () => {
  online([row("old", "900")]);
  await store().init("user-a");
  await enqueueOutboxMutation("user-a", createOutboxMutation({ userId: "user-a", domain: "budget", kind: "reset_budget", payload: {} }));
  await clearIncomePaymentsLocal("user-a");
  await store().save(payment());
  await settle();
  expect(mockWrites).toEqual([]);
  expect(store().payments.map((item) => item.id)).toEqual([ID]);
});

it("never shows one account's payments to another, and clears a deleted account", async () => {
  offline();
  await store().init("user-a");
  await store().save(payment());
  mockSession = "user-b";
  await store().init("user-b");
  expect(store()).toMatchObject({ payments: [], ready: false });
  await clearIncomePaymentsLocal("user-a");
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.includes("income_payments"))).toEqual([]);
  expect((await loadOutboxQueue("user-a")).items).toHaveLength(0);
});
