import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearAutomationForDeletedAccount, useAutomationStore } from "../automationStore";

const mockRead = jest.fn();
jest.mock("@/utils/budgetCycleAutoRollover", () => ({ readCycleRollovers: () => mockRead() }));
const store = () => useAutomationStore.getState();
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(async () => { await AsyncStorage.clear(); await store().init(null); mockRead.mockReset(); });

it("logs nothing by itself until the person switches it on", async () => {
  await store().init("ama");
  expect(store().autoLogBills).toBe(false);
  store().save(() => ({ autoLogBills: true }));
  await settled(); await store().init(null); await store().init("ama");
  expect(store().autoLogBills).toBe(true);
});

it("keeps two people on one phone apart", async () => {
  await store().init("ama");
  store().save(() => ({ autoLogBills: true, handled: ["rent"] }));
  await settled(); await store().init("kofi");
  expect(store()).toMatchObject({ autoLogBills: false, handled: [], rollovers: [] });
});

it("keeps the last list when the account cannot be reached", async () => {
  await store().init("ama");
  mockRead.mockResolvedValueOnce([{ sourceCycleId: "dec" }]).mockResolvedValueOnce(null);
  await store().refresh(); await store().refresh();
  expect(store().rollovers).toHaveLength(1);
});

it("drops an answer that arrives after signing out", async () => {
  await store().init("ama");
  let answer!: (value: unknown) => void;
  mockRead.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  const pending = store().refresh();
  await store().init(null); answer([{ sourceCycleId: "dec" }]); await pending;
  expect(store().rollovers).toEqual([]);
});

it("starts clean from an unreadable copy, and forgets a deleted account", async () => {
  await AsyncStorage.setItem("@cediwise_automation:ama", "{oops");
  await store().init("ama");
  expect(store()).toMatchObject({ ready: true, autoLogBills: false });
  store().save(() => ({ autoLogBills: true }));
  await clearAutomationForDeletedAccount("ama");
  expect(await AsyncStorage.getItem("@cediwise_automation:ama")).toBeNull();
});
