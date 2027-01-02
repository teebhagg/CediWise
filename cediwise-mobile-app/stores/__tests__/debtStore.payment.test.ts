/** @jest-environment node */

import { useDebtStore } from "../debtStore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { enqueueMutation } from "@/utils/budgetStorage";
import { trySyncMutation, trySyncMutationWithin } from "@/utils/budgetSync";
import { useBudgetStore } from "@/stores/budgetStore";
import type { BudgetMutation } from "@/types/budget";

jest.mock("@/utils/budgetStorage", () => ({
  enqueueMutation: jest.fn(async (_userId: string, mutation: unknown) => mutation),
  loadBudgetQueue: jest.fn(async () => ({ items: [] })),
}));
jest.mock("@/utils/budgetSync", () => {
  const trySyncMutation = jest.fn(async (..._args: unknown[]) => ({ ok: true }));
  return {
    trySyncMutation,
    trySyncMutationWithin: jest.fn(async (...args: unknown[]) => trySyncMutation(...args)),
    SYNC_WAIT_TIMEOUT_ERROR: "Saved on this device. It will sync when the connection is back.",
  };
});
jest.mock("@/utils/supabase", () => ({ supabase: {} }));
jest.mock("@/stores/budgetStore", () => ({
  useBudgetStore: { getState: jest.fn() },
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { setItem: jest.fn(async () => undefined), getItem: jest.fn(async () => null) },
}));

describe("debtStore recordPayment", () => {
  const persistState = jest.fn(async () => undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    (useBudgetStore.getState as jest.Mock).mockReturnValue({
      state: {
        version: 1,
        userId: "user-a",
        prefs: {},
        incomeSources: [],
        cycles: [{ id: "cycle-a" }],
        categories: [],
        transactions: [],
        updatedAt: "2026-11-28T00:00:00.000Z",
      },
      persistState,
    });
    useDebtStore.setState({
      userId: "user-a",
      debts: [{
        id: "debt-a",
        userId: "user-a",
        name: "Loan",
        totalAmount: 500,
        remainingAmount: 300,
        monthlyPayment: 50,
        interestRate: null,
        startDate: "2026-01-01",
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }],
      payments: [],
      paymentHistoryError: null,
      isLoading: false,
      error: null,
    });
  });

  it("queues one atomic payment and keeps both local records in sync", async () => {
    const payment = await useDebtStore.getState().recordPayment("debt-a", 75, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: 12.5,
    });

    expect(enqueueMutation).toHaveBeenCalledTimes(1);
    const queued = (enqueueMutation as jest.Mock).mock.calls[0][1];
    expect(queued.kind).toBe("record_debt_payment");
    expect(queued.id).toBe(queued.payload.client_id);
    expect(queued.payload).toMatchObject({
      debt_id: "debt-a",
      amount: 75,
      cycle_id: "cycle-a",
      occurred_at: "2026-11-28T12:00:00.000Z",
      interest_rate_at_payment: 12.5,
    });
    expect(trySyncMutation).toHaveBeenCalledTimes(1);
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(225);
    expect(useDebtStore.getState().payments).toEqual([expect.objectContaining({
      id: queued.payload.client_id,
      remainingBefore: 300,
      remainingAfter: 225,
      interestRateAtPayment: 12.5,
      budgetTransactionId: queued.payload.budget_transaction_id,
      isPending: false,
    })]);
    expect(persistState).toHaveBeenCalledWith(expect.objectContaining({
      transactions: [expect.objectContaining({
        id: queued.payload.budget_transaction_id,
        debtId: "debt-a",
        amount: 75,
      })],
    }));
  });

  it("records a payment with a fixed ID only once", async () => {
    const details = { cycleId: "cycle-a", categoryId: null, occurredAt: "2026-11-28T12:00:00.000Z", interestRateAtPayment: null };
    const first = await useDebtStore.getState().recordPayment("debt-a", 75, details, "proposal-1");
    const again = await useDebtStore.getState().recordPayment("debt-a", 75, details, "proposal-1");
    expect([first.id, again.id]).toEqual(["proposal-1", "proposal-1"]);
    expect(enqueueMutation).toHaveBeenCalledTimes(1);
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(225);
  });

  it("keeps the payment visibly pending when the RPC cannot sync", async () => {
    (trySyncMutation as jest.Mock).mockResolvedValueOnce({ ok: false, error: "offline" });

    const payment = await useDebtStore.getState().recordPayment("debt-a", 25, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    });

    expect(payment.isPending).toBe(true);
    expect(payment.syncError).toBe("offline");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(275);
    expect(useDebtStore.getState().payments[0].isPending).toBe(true);
  });

  it("returns as saved on this device after a bounded wait instead of holding the save open", async () => {
    (trySyncMutationWithin as jest.Mock).mockImplementationOnce(async () => ({
      ok: false,
      error: "Saved on this device. It will sync when the connection is back.",
      terminal: false,
    }));

    const payment = await useDebtStore.getState().recordPayment("debt-a", 25, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    });

    expect(trySyncMutationWithin).toHaveBeenCalledWith("user-a", expect.anything(), 1_500);
    expect(payment.isPending).toBe(true);
    expect(payment.syncError).toBe("Saved on this device. It will sync when the connection is back.");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(275);
  });

  it("keeps an authoritative background refresh instead of replacing it with the stale optimistic row", async () => {
    (trySyncMutation as jest.Mock).mockImplementationOnce(async (_userId: string, mutation: BudgetMutation) => {
      const clientId = mutation.payload.client_id as string;
      const budgetTransactionId = mutation.payload.budget_transaction_id;
      if (typeof budgetTransactionId !== "string") throw new Error("Expected linked budget transaction id");
      useDebtStore.setState({
        debts: [{ ...useDebtStore.getState().debts[0], remainingAmount: 275 }],
        payments: [{
          id: clientId,
          userId: "user-a",
          debtId: "debt-a",
          amount: 20,
          remainingBefore: 295,
          remainingAfter: 275,
          interestRateAtPayment: null,
          budgetTransactionId,
          cycleId: "cycle-a",
          categoryId: null,
          occurredAt: "2026-11-28T12:00:00.000Z",
          createdAt: "2026-11-28T12:00:00.000Z",
          source: "app",
          isPending: false,
        }],
      });
      return { ok: true };
    });

    const payment = await useDebtStore.getState().recordPayment("debt-a", 20, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    });

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(275);
    expect(payment).toMatchObject({ remainingBefore: 295, remainingAfter: 275, isPending: false });
  });

  it("rejects a sub-pesewa payment instead of sending an amount the RPC will refuse", async () => {
    await expect(useDebtStore.getState().recordPayment("debt-a", 0.304, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    })).rejects.toThrow("Payment must be greater than zero");
    expect(enqueueMutation).not.toHaveBeenCalled();
  });

  it("allows only one concurrent payment operation per debt", async () => {
    let releaseEnqueue: ((value: unknown) => void) | undefined;
    (enqueueMutation as jest.Mock).mockImplementationOnce((_userId: string, mutation: unknown) =>
      new Promise((resolve) => { releaseEnqueue = (value) => resolve(value); }),
    );
    const details = {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    };
    const first = useDebtStore.getState().recordPayment("debt-a", 10, details);
    await expect(useDebtStore.getState().recordPayment("debt-a", 10, details))
      .rejects.toThrow("already being saved");
    releaseEnqueue?.((enqueueMutation as jest.Mock).mock.calls[0][1]);
    await first;
    expect(enqueueMutation).toHaveBeenCalledTimes(1);
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(290);
  });

  it("reconciles a terminal background refusal for cached payment and void projections", async () => {
    const debt = useDebtStore.getState().debts[0];
    const payment = {
      id: "payment-a",
      userId: "user-a",
      debtId: debt.id,
      amount: 75,
      remainingBefore: 300,
      remainingAfter: 225,
      interestRateAtPayment: null,
      budgetTransactionId: "transaction-a",
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      createdAt: "2026-11-28T12:00:00.000Z",
      source: "app" as const,
      isPending: true,
    };
    useDebtStore.setState({ debts: [{ ...debt, remainingAmount: 225 }], payments: [payment] });
    await useDebtStore.getState().settleTerminalPaymentMutation("user-a", {
      id: payment.id,
      userId: "user-a",
      kind: "record_debt_payment",
      payload: { client_id: payment.id, debt_id: debt.id, amount: 75 },
      createdAt: payment.createdAt,
      retryCount: 0,
    }, "rejected");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(300);
    expect(useDebtStore.getState().payments).toEqual([]);

    useDebtStore.setState({
      debts: [{ ...debt, remainingAmount: 300 }],
      payments: [{ ...payment, isPending: false, isVoidPending: true, voidedAt: payment.createdAt }],
    });
    await useDebtStore.getState().settleTerminalPaymentMutation("user-a", {
      id: "void-a",
      userId: "user-a",
      kind: "void_debt_payment",
      payload: { payment_id: payment.id, amount: 75 },
      createdAt: payment.createdAt,
      retryCount: 0,
    }, "rejected");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(225);
    expect(useDebtStore.getState().payments[0]).toMatchObject({ voidedAt: null, isVoidPending: false });
  });

  it("replays a later queued payment after an earlier payment is refused", async () => {
    const debt = useDebtStore.getState().debts[0];
    const refused = {
      id: "payment-refused",
      userId: "user-a",
      debtId: debt.id,
      amount: 20,
      remainingBefore: 100,
      remainingAfter: 80,
      interestRateAtPayment: null,
      budgetTransactionId: "transaction-refused",
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      createdAt: "2026-11-28T12:00:00.000Z",
      source: "app" as const,
      isPending: true,
      isBalanceProjected: true,
    };
    const later = { ...refused, id: "payment-later", amount: 30, remainingAfter: 50, budgetTransactionId: "transaction-later" };
    useDebtStore.setState({ debts: [{ ...debt, totalAmount: 100, remainingAmount: 50 }], payments: [later, refused] });

    await useDebtStore.getState().settleTerminalPaymentMutation("user-a", {
      id: refused.id,
      userId: "user-a",
      kind: "record_debt_payment",
      payload: {
        client_id: refused.id,
        debt_id: debt.id,
        amount: 20,
        confirmed_remaining_amount: 100,
        projected_remaining_amount: 70,
        replayed_pending_record_ids: [later.id],
        pending_record_snapshots: [{ id: later.id, remaining_before: 100, remaining_after: 70, is_balance_projected: true }],
      },
      createdAt: refused.createdAt,
      retryCount: 0,
    }, "rejected");

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(70);
    expect(useDebtStore.getState().payments).toEqual([expect.objectContaining({
      id: later.id,
      remainingBefore: 100,
      remainingAfter: 70,
      isPending: true,
      isBalanceProjected: true,
    })]);
  });

  it("preserves a void confirmed by the server after a duplicate-void rejection", async () => {
    const debt = useDebtStore.getState().debts[0];
    const payment = {
      id: "payment-already-voided",
      userId: "user-a",
      debtId: debt.id,
      amount: 75,
      remainingBefore: 300,
      remainingAfter: 225,
      interestRateAtPayment: null,
      budgetTransactionId: "transaction-voided",
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      createdAt: "2026-11-28T12:00:00.000Z",
      source: "app" as const,
      isPending: false,
      isVoidPending: true,
      isBalanceProjected: true,
      voidedAt: "2026-11-29T12:00:00.000Z",
    };
    useDebtStore.setState({ debts: [{ ...debt, remainingAmount: 300 }], payments: [payment] });

    await useDebtStore.getState().settleTerminalPaymentMutation("user-a", {
      id: "void-duplicate",
      userId: "user-a",
      kind: "void_debt_payment",
      payload: {
        payment_id: payment.id,
        amount: payment.amount,
        confirmed_remaining_amount: 225,
        projected_remaining_amount: 225,
        confirmed_voided_at: "2026-11-29T12:00:00.000Z",
      },
      createdAt: "2026-11-30T12:00:00.000Z",
      retryCount: 0,
    }, "already voided");

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(225);
    expect(useDebtStore.getState().payments[0]).toMatchObject({
      voidedAt: "2026-11-29T12:00:00.000Z",
      isVoidPending: false,
      voidSyncError: undefined,
    });
  });

  it("keeps a terminal settlement queued for retry if the atomic cache write fails", async () => {
    const debt = useDebtStore.getState().debts[0];
    const payment = {
      id: "payment-cache-retry",
      userId: "user-a",
      debtId: debt.id,
      amount: 10,
      remainingBefore: 300,
      remainingAfter: 290,
      interestRateAtPayment: null,
      budgetTransactionId: "transaction-cache-retry",
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      createdAt: "2026-11-28T12:00:00.000Z",
      source: "app" as const,
      isPending: true,
    };
    useDebtStore.setState({ debts: [{ ...debt, remainingAmount: 290 }], payments: [payment] });
    const mutation = {
      id: payment.id,
      userId: "user-a",
      kind: "record_debt_payment" as const,
      payload: { client_id: payment.id, debt_id: debt.id, amount: 10 },
      createdAt: payment.createdAt,
      retryCount: 0,
    };
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error("disk full"));

    await expect(useDebtStore.getState().settleTerminalPaymentMutation("user-a", mutation, "rejected"))
      .rejects.toThrow("disk full");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(290);
    expect(useDebtStore.getState().payments[0].isPending).toBe(true);

    await useDebtStore.getState().settleTerminalPaymentMutation("user-a", mutation, "rejected");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(300);
    expect(useDebtStore.getState().payments).toEqual([]);
  });

  it("rolls back a terminally refused payment instead of claiming it will retry", async () => {
    (trySyncMutation as jest.Mock).mockResolvedValueOnce({
      ok: false,
      terminal: true,
      error: "Payment exceeds remaining debt balance",
    });

    await expect(useDebtStore.getState().recordPayment("debt-a", 75, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    })).rejects.toThrow("Payment was not recorded");

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(300);
    expect(useDebtStore.getState().payments).toEqual([]);
    // The shared outbox refusal handler owns the linked budget rollback.
    expect(persistState).toHaveBeenCalledTimes(1);
  });

  it("accepts a final 0.20 payment after 0.10 was paid from a 0.30 balance", async () => {
    useDebtStore.setState({ debts: [{ ...useDebtStore.getState().debts[0], totalAmount: 0.30, remainingAmount: 0.20 }] });

    const payment = await useDebtStore.getState().recordPayment("debt-a", 0.20, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    });

    expect(payment.remainingAfter).toBe(0);
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(0);
    expect(useDebtStore.getState().debts[0].isActive).toBe(false);
  });

  it("does not publish A's queued payment into B after an account switch", async () => {
    let releaseEnqueue: ((value: unknown) => void) | undefined;
    (enqueueMutation as jest.Mock).mockImplementationOnce((_userId: string, mutation: unknown) =>
      new Promise((resolve) => {
        releaseEnqueue = (value) => resolve(value);
      }),
    );

    const operation = useDebtStore.getState().recordPayment("debt-a", 75, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    });
    useDebtStore.setState({
      userId: "user-b",
      debts: [{ ...useDebtStore.getState().debts[0], id: "debt-b", userId: "user-b", remainingAmount: 900 }],
      payments: [],
    });
    releaseEnqueue?.((enqueueMutation as jest.Mock).mock.calls[0][1]);

    await expect(operation).rejects.toThrow("account changed");
    expect(useDebtStore.getState().debts[0]).toMatchObject({ id: "debt-b", remainingAmount: 900 });
    expect(useDebtStore.getState().payments).toEqual([]);
    expect(trySyncMutation).not.toHaveBeenCalled();
    expect(persistState).not.toHaveBeenCalled();
  });

  it("rejects an A-to-B-to-A stale payment continuation", async () => {
    let releaseEnqueue: ((value: unknown) => void) | undefined;
    (enqueueMutation as jest.Mock).mockImplementationOnce((_userId: string, mutation: unknown) =>
      new Promise((resolve) => {
        releaseEnqueue = (value) => resolve(value);
      }),
    );

    const operation = useDebtStore.getState().recordPayment("debt-a", 75, {
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      interestRateAtPayment: null,
    });
    useDebtStore.setState({ userId: "user-b", debts: [], payments: [] });
    useDebtStore.setState({ userId: "user-a", debts: [{ ...useDebtStore.getState().debts[0], remainingAmount: 300 }], payments: [] });
    releaseEnqueue?.((enqueueMutation as jest.Mock).mock.calls[0][1]);

    await expect(operation).rejects.toThrow("account changed");
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(300);
    expect(useDebtStore.getState().payments).toEqual([]);
    expect(trySyncMutation).not.toHaveBeenCalled();
  });

  it("stores and queues non-monthly loan terms without a false monthly payment", async () => {
    await useDebtStore.getState().addDebt({
      name: "Weekly flat loan",
      totalAmount: 900,
      remainingAmount: 600,
      monthlyPayment: 0,
      scheduledPaymentAmount: 150,
      repaymentFrequency: "weekly",
      loanType: "flat_rate",
      interestRate: 5,
      interestRatePeriod: "monthly",
      quotedTotalRepayable: 1200,
      termCount: 8,
      termUnit: "weeks",
      prepaymentTreatment: "unknown",
    });

    const debt = useDebtStore.getState().debts[0];
    expect(debt).toMatchObject({
      monthlyPayment: 0,
      scheduledPaymentAmount: 150,
      repaymentFrequency: "weekly",
      loanType: "flat_rate",
      interestRatePeriod: "monthly",
      quotedTotalRepayable: 1200,
      termCount: 8,
      termUnit: "weeks",
      prepaymentTreatment: "unknown",
    });
    const queued = (enqueueMutation as jest.Mock).mock.calls[0][1];
    expect(queued.payload).toMatchObject({
      monthly_payment: 0,
      scheduled_payment_amount: 150,
      repayment_frequency: "weekly",
      loan_type: "flat_rate",
      quoted_total_repayable: 1200,
      term_count: 8,
      term_unit: "weeks",
    });
  });

  it("keeps monthly compatibility payment synchronized when editing a schedule", async () => {
    await useDebtStore.getState().updateDebt("debt-a", {
      scheduledPaymentAmount: 40,
      repaymentFrequency: "monthly",
    });

    expect(useDebtStore.getState().debts[0]).toMatchObject({
      monthlyPayment: 40,
      scheduledPaymentAmount: 40,
      repaymentFrequency: "monthly",
    });
    const queued = (enqueueMutation as jest.Mock).mock.calls[0][1];
    expect(queued.payload).toMatchObject({
      monthly_payment: 40,
      scheduled_payment_amount: 40,
      repayment_frequency: "monthly",
    });
  });

  it("voids an app payment with a separate idempotent outbox mutation", async () => {
    const payment = {
      id: "00000000-0000-0000-0000-000000000841",
      userId: "user-a",
      debtId: "debt-a",
      amount: 75,
      remainingBefore: 300,
      remainingAfter: 225,
      interestRateAtPayment: 12.5,
      budgetTransactionId: "00000000-0000-0000-0000-000000000851",
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      createdAt: "2026-11-28T12:00:00.000Z",
      source: "app" as const,
      isPending: false,
    };
    useDebtStore.setState({
      debts: [{ ...useDebtStore.getState().debts[0], remainingAmount: 225 }],
      payments: [payment],
    });
    (useBudgetStore.getState as jest.Mock).mockReturnValue({
      state: {
        version: 1,
        userId: "user-a",
        prefs: {},
        incomeSources: [],
        cycles: [{ id: "cycle-a" }],
        categories: [],
        transactions: [{
          id: payment.budgetTransactionId,
          userId: "user-a",
          cycleId: "cycle-a",
          bucket: "needs",
          categoryId: null,
          amount: 75,
          note: "Debt Payment",
          occurredAt: payment.occurredAt,
          source: "manual",
          debtId: payment.debtId,
          createdAt: payment.createdAt,
        }],
        updatedAt: "2026-11-28T00:00:00.000Z",
      },
      persistState,
    });

    const voided = await useDebtStore.getState().voidPayment(payment.id);

    const queued = (enqueueMutation as jest.Mock).mock.calls[0][1];
    expect(queued.kind).toBe("void_debt_payment");
    expect(queued.payload).toMatchObject({ payment_id: payment.id });
    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(300);
    expect(voided.isVoidPending).toBe(false);
    expect(voided.voidedAt).toBeTruthy();
    expect(persistState).toHaveBeenCalledWith(expect.objectContaining({
      transactions: [expect.objectContaining({ amount: 0, note: "Voided Debt Payment" })],
    }));
  });

  it("does not overwrite the shared terminal-settlement budget projection", async () => {
    const payment = {
      id: "00000000-0000-0000-0000-000000000841",
      userId: "user-a",
      debtId: "debt-a",
      amount: 75,
      remainingBefore: 300,
      remainingAfter: 225,
      interestRateAtPayment: null,
      budgetTransactionId: "00000000-0000-0000-0000-000000000851",
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      createdAt: "2026-11-28T12:00:00.000Z",
      source: "app" as const,
      isPending: false,
    };
    useDebtStore.setState({ debts: [{ ...useDebtStore.getState().debts[0], remainingAmount: 225 }], payments: [payment] });
    (useBudgetStore.getState as jest.Mock).mockReturnValue({
      state: {
        version: 1,
        userId: "user-a",
        prefs: {},
        incomeSources: [],
        cycles: [{ id: "cycle-a" }],
        categories: [],
        transactions: [{
          id: payment.budgetTransactionId,
          userId: "user-a",
          cycleId: "cycle-a",
          bucket: "needs",
          categoryId: null,
          amount: 75,
          note: "Debt Payment",
          occurredAt: payment.occurredAt,
          source: "manual",
          debtId: payment.debtId,
          createdAt: payment.createdAt,
        }],
        updatedAt: "2026-11-28T00:00:00.000Z",
      },
      persistState,
    });
    (trySyncMutation as jest.Mock).mockResolvedValueOnce({
      ok: false,
      terminal: true,
      error: "Payment not found",
    });

    await expect(useDebtStore.getState().voidPayment(payment.id)).rejects.toThrow("could not be voided");

    expect(useDebtStore.getState().debts[0].remainingAmount).toBe(225);
    expect(useDebtStore.getState().payments[0]).toMatchObject({ voidedAt: null, isVoidPending: false });
    expect(persistState).toHaveBeenCalledTimes(1);
    expect(persistState).toHaveBeenCalledWith(expect.objectContaining({
      transactions: [expect.objectContaining({ amount: 0, note: "Voided Debt Payment" })],
    }));
  });

  it("does not publish a void result into another account while local persistence is pending", async () => {
    const payment = {
      id: "00000000-0000-0000-0000-000000000841",
      userId: "user-a",
      debtId: "debt-a",
      amount: 75,
      remainingBefore: 300,
      remainingAfter: 225,
      interestRateAtPayment: null,
      budgetTransactionId: "00000000-0000-0000-0000-000000000851",
      cycleId: "cycle-a",
      categoryId: null,
      occurredAt: "2026-11-28T12:00:00.000Z",
      createdAt: "2026-11-28T12:00:00.000Z",
      source: "app" as const,
      isPending: false,
    };
    useDebtStore.setState({ debts: [{ ...useDebtStore.getState().debts[0], remainingAmount: 225 }], payments: [payment] });
    let releasePersist: (() => void) | undefined;
    persistState.mockImplementationOnce(() => new Promise((resolve) => { releasePersist = () => resolve(undefined); }));
    (useBudgetStore.getState as jest.Mock).mockReturnValue({
      state: { userId: "user-a", version: 1, prefs: {}, incomeSources: [], cycles: [{ id: "cycle-a" }], categories: [], transactions: [], updatedAt: "" },
      persistState,
    });

    const operation = useDebtStore.getState().voidPayment(payment.id);
    await Promise.resolve();
    await Promise.resolve();
    useDebtStore.setState({ userId: "user-b", debts: [{ ...useDebtStore.getState().debts[0], id: "debt-b", userId: "user-b", remainingAmount: 900 }], payments: [] });
    releasePersist?.();

    await expect(operation).rejects.toThrow("account changed");
    expect(useDebtStore.getState().debts[0]).toMatchObject({ id: "debt-b", remainingAmount: 900 });
    expect(useDebtStore.getState().payments).toEqual([]);
    expect(trySyncMutation).not.toHaveBeenCalled();
  });
});
