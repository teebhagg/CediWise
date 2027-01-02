import AsyncStorage from "@react-native-async-storage/async-storage";
import { AIChatStructuredMessageParser, storedActionId } from "@/hooks/aiChatStream";
import type { BudgetCategory, Debt } from "@/types/budget";
import { ensureTransactionDeleted, ExpenseGoneError } from "@/utils/budgetMutationRecovery";
import { type AIActionHandlers, type AIActionMessage, type SavedRecord, confirmAIAction, expenseIdFor, planAIAction, setAIActionStatus } from "@/utils/aiActions";
import { supabase } from "@/utils/supabase";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"));
jest.mock("@/utils/supabase", () => ({ supabase: { rpc: jest.fn() }, supabasePublicKey: "key" }));

const ACTION_ID = "11111111-2222-4333-8444-555555555555";
const food = { id: "food", name: "Food", bucket: "needs", limitAmount: 500 } as BudgetCategory;
const debt = { id: "loan", name: "Susu loan", remainingAmount: 300, isActive: true } as Debt;
const context = {
  categories: [food],
  debts: [debt],
  split: { needsPct: 0.5, wantsPct: 0.3, savingsPct: 0.2 },
  today: new Date(2026, 11, 30),
};
const plan = (action: AIActionMessage["action"], payload: Record<string, unknown>, overrides = {}) =>
  planAIAction({ type: "action", action, text: "", payload }, { ...context, ...overrides });
const handlers = () => ({
  addExpenses: jest.fn(async () => undefined),
  deleteExpense: jest.fn(async () => undefined),
  setCategoryLimit: jest.fn(async () => undefined),
  createCategory: jest.fn(async () => undefined),
  deleteCategory: jest.fn(async () => undefined),
  setSplit: jest.fn(async () => undefined),
  recordDebtPayment: jest.fn(async () => "payment-1"),
  voidDebtPayment: jest.fn(async () => undefined),
  createDebt: jest.fn(async () => undefined),
  deleteDebt: jest.fn(async () => undefined),
  hasRecord: jest.fn((_record: SavedRecord) => false),
}) satisfies AIActionHandlers;
async function runAndUndo(result: ReturnType<typeof planAIAction>, h: AIActionHandlers) {
  if ("error" in result) throw new Error(result.error);
  await (await result.run(h, ACTION_ID))();
}

describe("planAIAction", () => {
  it("creates a debt, and undo removes that same debt", async () => {
    const h = handlers();
    await runAndUndo(plan("create_debt", { name: "Ama", total_amount: 200 }), h);
    expect(h.createDebt).toHaveBeenCalledWith({ id: ACTION_ID, name: "Ama", totalAmount: 200, interestRate: null });
    expect(h.deleteDebt).toHaveBeenCalledWith(ACTION_ID);
  });

  it("shows the limit before and after, and undo restores it", async () => {
    const h = handlers();
    const result = plan("update_category_limit", { category_id: "invented", category_name: "food", new_limit: 650 });
    expect("lines" in result && result.lines).toEqual(["Food: ₵500.00 → ₵650.00"]);
    await runAndUndo(result, h);
    expect(h.setCategoryLimit.mock.calls).toEqual([["food", 650], ["food", 500]]);
  });

  it("refuses names and IDs that do not exist", () => {
    expect(plan("update_category_limit", { category_id: "invented", new_limit: 650 })).toHaveProperty("error");
    expect(plan("record_debt_payment", { debt_id: "invented", amount: 5 })).toHaveProperty("error");
    expect(plan("bulk_create_transactions", { transactions: [{ cat: "Boat", amt: 5 }] })).toHaveProperty("error");
  });

  it("saves all expenses in one call with IDs that repeat on a retry", async () => {
    const h = handlers();
    await runAndUndo(plan("bulk_create_transactions", { transactions: [{ cat: "Food", amt: 25, qty: 2, date: "2026-12-29" }] }), h);
    expect(h.addExpenses).toHaveBeenCalledTimes(1);
    const rows = (h.addExpenses.mock.calls as unknown as [{ id: string; amount: number }[]][])[0][0];
    expect(rows.map((row) => row.id)).toEqual([expenseIdFor(ACTION_ID, 0), expenseIdFor(ACTION_ID, 1)]);
    expect(rows[0].id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(h.deleteExpense).toHaveBeenCalledTimes(2);
  });

  it("finishes undoing several expenses when the first try stopped partway", async () => {
    const h = handlers();
    let account: string[] = [];
    let failOnce = expenseIdFor(ACTION_ID, 1);
    h.addExpenses.mockImplementation((async (rows: { id: string }[]) => { account = rows.map(({ id }) => id); }) as never);
    h.deleteExpense.mockImplementation(((id: string) => ensureTransactionDeleted(id, [], async () => {
      if (id === failOnce) { failOnce = ""; throw new Error("offline"); }
      if (!account.includes(id)) throw new ExpenseGoneError();
      account = account.filter((other) => other !== id);
    })) as never);
    const result = plan("bulk_create_transactions", { transactions: [{ cat: "Food", amt: 25, qty: 3, date: "2026-12-29" }] });
    if ("error" in result) throw new Error(result.error);
    const undo = await result.run(h, ACTION_ID);
    await expect(undo()).rejects.toThrow("offline");
    expect(account).toHaveLength(2);
    await undo();
    expect(account).toEqual([]);
  });

  it.each([
    [{ cat: "Food" }], [{ cat: "Food", amt: -1 }], [{ cat: "Food", amt: 1, qty: 1000 }],
    [{ cat: "Food", amt: 1, date: "2026-02-31" }], [{ cat: "Food", amt: 1, date: "2026-12-31" }],
  ])("refuses the expense %j", (row) => {
    expect(plan("bulk_create_transactions", { transactions: [row] })).toHaveProperty("error");
  });

  it("needs a split that totals 100% and an existing budget", async () => {
    expect(plan("reallocate_budget", { needs_pct: 0.5, wants_pct: 0.5, savings_pct: 0.2 })).toHaveProperty("error");
    expect(plan("reallocate_budget", { needs_pct: 50, wants_pct: 30, savings_pct: 20 }, { split: null })).toHaveProperty("error");
    const h = handlers();
    await runAndUndo(plan("reallocate_budget", { needs_pct: 60, wants_pct: 20, savings_pct: 20 }), h);
    expect(h.setSplit.mock.calls).toEqual([[{ needsPct: 0.6, wantsPct: 0.2, savingsPct: 0.2 }], [context.split]]);
  });

  it("records a debt payment up to the balance, and undo voids it", async () => {
    expect(plan("record_debt_payment", { debt_id: "loan", amount: 301 })).toHaveProperty("error");
    const h = handlers();
    await runAndUndo(plan("record_debt_payment", { debt_id: "loan", amount: 100 }), h);
    expect(h.recordDebtPayment).toHaveBeenCalledWith("loan", 100, ACTION_ID);
    expect(h.voidDebtPayment).toHaveBeenCalledWith("payment-1");
  });
});

describe("saved action status", () => {
  const rpc = supabase!.rpc as jest.Mock;
  beforeEach(() => rpc.mockReset());

  it("keeps the status when a chat is loaded again", () => {
    const parsed = AIChatStructuredMessageParser.parseMaybe({ type: "action", action: "create_debt", text: "", payload: {}, status: "applied" });
    expect(parsed).toHaveProperty("status", "applied");
  });

  it("knows an unfinished one, and its first ID, when a chat is loaded again", () => {
    expect(AIChatStructuredMessageParser.parseMaybe({ type: "action", action: "create_debt", text: "", payload: {}, status: "applying" })).toHaveProperty("status", "applying");
    expect(storedActionId({ id: "row", metadata: { action_id: ACTION_ID } })).toBe(ACTION_ID);
    expect(storedActionId({ id: "row", metadata: null })).toBe("row");
  });

  it("reports an action that was already applied elsewhere", async () => {
    rpc.mockResolvedValue({ data: "applied", error: null });
    await expect(setAIActionStatus(ACTION_ID, "applied")).resolves.toBe("applied");
  });

  it("waits for a reply that is still being saved, and fails when it cannot check", async () => {
    jest.useFakeTimers();
    rpc.mockResolvedValueOnce({ data: "missing", error: null }).mockResolvedValueOnce({ data: "ok", error: null });
    const pending = setAIActionStatus(ACTION_ID, "applied");
    await jest.advanceTimersByTimeAsync(2000);
    await expect(pending).resolves.toBe("ok");
    jest.useRealTimers();
    rpc.mockResolvedValueOnce({ data: null, error: new Error("offline") });
    await expect(setAIActionStatus(ACTION_ID, "applied")).rejects.toThrow("offline");
  });
});

describe("confirming an action", () => {
  const rpc = supabase!.rpc as jest.Mock;
  /** The server's side of set_ai_action_status. `lose` drops the reply after the change was made. */
  let server: { status: string; claim: string | null; lose: string[] };
  let debts: string[];
  const message = { type: "action", action: "create_debt", text: "", payload: { name: "Ama", total_amount: 200 }, actionId: ACTION_ID } as const;
  const confirm = (h: AIActionHandlers) => {
    const result = plan(message.action, message.payload);
    if ("error" in result) throw new Error(result.error);
    return confirmAIAction(message, result, h);
  };
  const phone = () => ({
    ...handlers(),
    createDebt: jest.fn(async ({ id }: { id: string }) => { debts.push(id); }),
    hasRecord: jest.fn(({ kind, id }: SavedRecord) => kind === "debt" && debts.includes(id)),
  });

  beforeEach(async () => {
    await AsyncStorage.clear();
    debts = [];
    server = { status: "pending", claim: null, lose: [] };
    rpc.mockReset().mockImplementation(async (_name, { p_status: status, p_claim: claim }) => {
      const mine = claim !== null && server.claim === claim;
      const allowed = (server.status === "pending" && status === "applying") || (server.status === "applying" && mine);
      const data = allowed ? "ok" : server.status;
      if (allowed) { server.status = status; server.claim = status === "applying" ? claim : null; }
      if (server.lose[0] === status) { server.lose.shift(); return { data: null, error: new Error("network") }; }
      return { data, error: null };
    });
  });

  it("marks it applied only after it is saved", async () => {
    const h = phone();
    h.createDebt.mockImplementation(async ({ id }) => { expect(server.status).toBe("applying"); debts.push(id); });
    await expect(confirm(h)).resolves.toMatchObject({ outcome: "applied" });
    expect(server.status).toBe("applied");
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it("can be confirmed again when the reply to the claim was lost", async () => {
    server.lose = ["applying"];
    const h = phone();
    await expect(confirm(h)).resolves.toMatchObject({ outcome: "failed", reason: "offline" });
    expect(debts).toEqual([]);
    await expect(confirm(h)).resolves.toMatchObject({ outcome: "applied" });
    expect(debts).toEqual([ACTION_ID]);
  });

  it("does not save twice when the app stopped after saving", async () => {
    server.lose = ["applied"];
    const h = phone();
    await confirm(h);
    server.status = "applying";
    server.claim = await AsyncStorage.getItem(`@cediwise_ai_action_claim:${ACTION_ID}`);
    expect(server.claim).not.toBeNull();
    await expect(confirm(h)).resolves.toEqual({ outcome: "applied", undo: null });
    expect(h.createDebt).toHaveBeenCalledTimes(1);
    expect(server.status).toBe("applied");
  });

  it("leaves it alone while another phone is saving it", async () => {
    Object.assign(server, { status: "applying", claim: "another-phone" });
    const h = phone();
    await expect(confirm(h)).resolves.toEqual({ outcome: "handled", status: "applying" });
    expect(h.createDebt).not.toHaveBeenCalled();
  });

  it("releases it when nothing was saved, and keeps it when the save had gone through", async () => {
    const h = phone();
    h.createDebt.mockRejectedValueOnce(new Error("full"));
    await expect(confirm(h)).resolves.toMatchObject({ outcome: "failed", reason: "save" });
    expect(server.status).toBe("pending");
    h.createDebt.mockImplementationOnce(async ({ id }) => { debts.push(id); throw new Error("refresh failed"); });
    await expect(confirm(h)).resolves.toMatchObject({ outcome: "applied" });
    expect(server.status).toBe("applied");
  });
});
