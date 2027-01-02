import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearLearningPathsForDeletedAccount, useLearningPathsStore } from "../learningPathsStore";

jest.mock("@react-native-async-storage/async-storage", () => require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
const store = () => useLearningPathsStore.getState();
const answer = (value: string) => store().update("payslip", (record) => ({ ...record, inputs: { gross: value } }));

beforeEach(async () => { await store().init(null); await AsyncStorage.clear(); });

it("keeps each account's figures apart on a shared phone", async () => {
  await store().init("ama");
  answer("4000");
  await store().init("kofi");
  expect(store().records).toEqual({});
  await store().init("ama");
  expect(store().records.payslip.inputs.gross).toBe("4000");
});

it("saves the last of several quick changes", async () => {
  await store().init("ama");
  answer("1"); answer("12"); answer("123");
  await store().init(null);
  await store().init("ama");
  expect(store().records.payslip.inputs.gross).toBe("123");
});

it("ignores changes made before loading, and removes everything with the account", async () => {
  answer("9");
  expect(store().records).toEqual({});
  await store().init("ama");
  answer("4000");
  await clearLearningPathsForDeletedAccount("ama");
  await store().init("ama");
  expect(store().records).toEqual({});
});

it("starts again from an unreadable copy", async () => {
  await AsyncStorage.setItem("@cediwise_learning_paths:ama", "{broken");
  await store().init("ama");
  expect(store()).toMatchObject({ ready: true, records: {} });
});
