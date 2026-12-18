/** @jest-environment node */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadBudgetQueue } from "@/utils/budgetStorage";
import { useDebtStore } from "../debtStore";

let mockDebtRows: Record<string, unknown>[] = [];
let mockPaymentRows: Record<string, unknown>[] = [];
let mockDebtReads: Record<string, unknown>[][] | null = null;
let mockDebtReadIndex = 0;
const mockFrom = jest.fn();

jest.mock("@/utils/budgetStorage", () => ({
  enqueueMutation: jest.fn(async (_userId: string, mutation: unknown) => mutation),
  loadBudgetQueue: jest.fn(async () => ({ items: [] })),
}));

jest.mock("@/utils/supabase", () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
  },
}));

const debtRow = {
  id: "00000000-0000-4000-8000-000000000001",
  user_id: "user-a",
  name: "Loan",
  total_amount: 300,
  remaining_amount: 300,
  monthly_payment: 30,
  interest_rate: null,
  start_date: "2026-01-01",
  is_active: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const payment = {
  id: "00000000-0000-4000-8000-000000000002",
  userId: "user-a",
  debtId: debtRow.id,
  amount: 75,
  remainingBefore: 300,
  remainingAfter: 225,
  interestRateAtPayment: null,
  budgetTransactionId: "00000000-0000-4000-8000-000000000003",
  cycleId: "00000000-0000-4000-8000-000000000004",
  categoryId: null,
  occurredAt: "2026-12-07T12:00:00.000Z",
  createdAt: "2026-12-07T12:00:00.000Z",
  source: "app" as const,
  isPending: true,
};

describe("debtStore refresh reconciliation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDebtRows = [debtRow];
    mockPaymentRows = [];
    mockDebtReads = null;
    mockDebtReadIndex = 0;
    mockFrom.mockImplementation((table: string) => {
      const rows = table === "debts"
        ? (mockDebtReads ? mockDebtReads[Math.min(mockDebtReadIndex++, mockDebtReads.length - 1)] : mockDebtRows)
        : mockPaymentRows;
      return {
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            order: jest.fn(async () => ({ data: rows, error: null })),
          })),
        })),
      };
    });
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
    jest.mocked(loadBudgetQueue).mockResolvedValue({ items: [] } as never);
    useDebtStore.setState({
      userId: "user-a",
      debts: [],
      payments: [],
      paymentHistoryError: null,
      isLoading: false,
      error: null,
    });
  });

  it("projects a queued payment against the remote balance and keeps its pending history row", async () => {
    jest.mocked(AsyncStorage.getItem).mockImplementation(async (key) =>
      key.includes("debt_payments") ? JSON.stringify([payment]) : null,
    );
    jest.mocked(loadBudgetQueue).mockResolvedValue({
      items: [{
        id: payment.id,
        userId: "user-a",
        kind: "record_debt_payment",
        payload: {
          client_id: payment.id,
          debt_id: debtRow.id,
          amount: payment.amount,
          budget_transaction_id: payment.budgetTransactionId,
          cycle_id: payment.cycleId,
          category_id: payment.categoryId,
          occurred_at: payment.occurredAt,
          interest_rate_at_payment: null,
        },
        createdAt: payment.createdAt,
        retryCount: 1,
      }],
    } as never);

    await useDebtStore.getState().loadDebts();

    expect(useDebtStore.getState().debts[0]).toMatchObject({ remainingAmount: 225, isActive: true });
    expect(useDebtStore.getState().payments).toEqual([expect.objectContaining({ id: payment.id, isPending: true })]);
  });

  it("rebuilds a lost local payment marker from the durable queue after a crash", async () => {
    jest.mocked(loadBudgetQueue).mockResolvedValue({
      items: [{
        id: payment.id,
        userId: "user-a",
        kind: "record_debt_payment",
        payload: {
          client_id: payment.id,
          debt_id: debtRow.id,
          amount: payment.amount,
          budget_transaction_id: payment.budgetTransactionId,
          cycle_id: payment.cycleId,
          category_id: payment.categoryId,
          occurred_at: payment.occurredAt,
          interest_rate_at_payment: null,
        },
        createdAt: payment.createdAt,
        retryCount: 1,
      }],
    } as never);

    await useDebtStore.getState().loadDebts();

    expect(useDebtStore.getState().debts[0]).toMatchObject({ remainingAmount: 225, isActive: true });
    expect(useDebtStore.getState().payments).toEqual([expect.objectContaining({
      id: payment.id,
      isPending: true,
      remainingBefore: 300,
      remainingAfter: 225,
    })]);

    await useDebtStore.getState().settleTerminalPaymentMutation("user-a", {
      id: payment.id,
      userId: "user-a",
      kind: "record_debt_payment",
      payload: { client_id: payment.id, debt_id: debtRow.id, amount: payment.amount },
      createdAt: payment.createdAt,
      retryCount: 1,
    }, "rejected");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(300);
    expect(useDebtStore.getState().payments).toEqual([]);
  });

  it("does not project or restore a queued payment that exceeds a balance reduced elsewhere", async () => {
    mockDebtRows = [{ ...debtRow, remaining_amount: 30 }];
    jest.mocked(AsyncStorage.getItem).mockImplementation(async (key) =>
      key.includes("debt_payments") ? JSON.stringify([{ ...payment, amount: 80, remainingBefore: 100, remainingAfter: 20 }]) : null,
    );
    jest.mocked(loadBudgetQueue).mockResolvedValue({
      items: [{
        id: payment.id,
        userId: "user-a",
        kind: "record_debt_payment",
        payload: {
          client_id: payment.id,
          debt_id: debtRow.id,
          amount: 80,
          budget_transaction_id: payment.budgetTransactionId,
          cycle_id: payment.cycleId,
          category_id: payment.categoryId,
          occurred_at: payment.occurredAt,
          interest_rate_at_payment: null,
        },
        createdAt: payment.createdAt,
        retryCount: 1,
      }],
    } as never);

    await useDebtStore.getState().loadDebts();

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(30);
    expect(useDebtStore.getState().payments[0]).toMatchObject({ isPending: true, isBalanceProjected: false });

    await useDebtStore.getState().settleTerminalPaymentMutation("user-a", {
      id: payment.id,
      userId: "user-a",
      kind: "record_debt_payment",
      payload: { client_id: payment.id, debt_id: debtRow.id, amount: 80, confirmed_remaining_amount: 30 },
      createdAt: payment.createdAt,
      retryCount: 1,
    }, "rejected");

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(30);
    expect(useDebtStore.getState().payments).toEqual([]);
  });

  it("projects a queued void against the remote balance and retains its void-pending marker", async () => {
    const remotePayment = {
      id: payment.id,
      user_id: "user-a",
      debt_id: debtRow.id,
      amount: payment.amount,
      remaining_before: 300,
      remaining_after: 225,
      budget_transaction_id: payment.budgetTransactionId,
      cycle_id: payment.cycleId,
      category_id: null,
      occurred_at: payment.occurredAt,
      created_at: payment.createdAt,
      source: "app",
      voided_at: null,
    };
    mockDebtRows = [{ ...debtRow, remaining_amount: 225 }];
    mockPaymentRows = [remotePayment];
    const pendingVoid = { ...payment, remainingBefore: 300, remainingAfter: 225, voidedAt: payment.createdAt, isPending: false, isVoidPending: true };
    jest.mocked(AsyncStorage.getItem).mockImplementation(async (key) =>
      key.includes("debt_payments") ? JSON.stringify([pendingVoid]) : null,
    );
    jest.mocked(loadBudgetQueue).mockResolvedValue({
      items: [{
        id: "00000000-0000-4000-8000-000000000005",
        userId: "user-a",
        kind: "void_debt_payment",
        payload: { client_id: "00000000-0000-4000-8000-000000000005", payment_id: payment.id },
        createdAt: payment.createdAt,
        retryCount: 1,
      }],
    } as never);

    await useDebtStore.getState().loadDebts();

    expect(useDebtStore.getState().debts[0]).toMatchObject({ remainingAmount: 300, isActive: true });
    expect(useDebtStore.getState().payments[0]).toMatchObject({ id: payment.id, isVoidPending: true });
  });

  it("drops a cached void-pending marker after its queue intent was terminally removed", async () => {
    const remotePayment = {
      id: payment.id,
      user_id: "user-a",
      debt_id: debtRow.id,
      amount: payment.amount,
      remaining_before: 300,
      remaining_after: 225,
      budget_transaction_id: payment.budgetTransactionId,
      cycle_id: payment.cycleId,
      category_id: null,
      occurred_at: payment.occurredAt,
      created_at: payment.createdAt,
      source: "app",
      voided_at: null,
    };
    mockDebtRows = [{ ...debtRow, remaining_amount: 225 }];
    mockPaymentRows = [remotePayment];
    const rejectedVoid = { ...payment, isPending: false, voidedAt: payment.createdAt, isVoidPending: true };
    jest.mocked(AsyncStorage.getItem).mockImplementation(async (key) =>
      key.includes("debt_payments") ? JSON.stringify([rejectedVoid]) : null,
    );

    await useDebtStore.getState().loadDebts();

    expect(useDebtStore.getState().debts[0]).toMatchObject({ remainingAmount: 225, isActive: true });
    expect(useDebtStore.getState().payments[0]).toMatchObject({ id: payment.id, isVoidPending: false, voidedAt: null });
  });

  it("keeps the previous debt snapshot when balance and history change during refresh", async () => {
    useDebtStore.setState({ debts: [{ ...debtRow, userId: "user-a", name: "Loan", totalAmount: 300, remainingAmount: 260, monthlyPayment: 30, interestRate: null, startDate: "2026-01-01", isActive: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }] });
    mockDebtReads = [
      [debtRow],
      [{ ...debtRow, remaining_amount: 225, updated_at: "2026-12-07T12:01:00.000Z" }],
    ];

    await useDebtStore.getState().loadDebts();

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(260);
    expect(useDebtStore.getState().paymentHistoryError).toContain("changed while refreshing");
    expect(useDebtStore.getState().isLoading).toBe(false);
  });
});
