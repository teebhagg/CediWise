/** @jest-environment node */

import { useRecurringExpensesStore } from "../recurringExpensesStore";

// An expired plan forces the auto-deactivate write, which is awaited before publishing.
const expiredRow = {
  id: "00000000-0000-4000-8000-000000000001",
  user_id: "user-A",
  name: "Old plan",
  amount: 10,
  frequency: "monthly",
  bucket: "needs",
  category_id: null,
  start_date: "2026-01-01",
  end_date: "2026-02-01",
  is_active: true,
  auto_allocate: false,
  version: 1,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

let releaseUpdate: (v: { data: any[]; error: null }) => void;
const updateDeferred = new Promise<{ data: any[]; error: null }>((res) => {
  releaseUpdate = res;
});

jest.mock("@/utils/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: [expiredRow], error: null }),
        }),
      }),
      update: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              lt: () => ({ select: () => updateDeferred }),
            }),
          }),
        }),
      }),
    }),
  },
}));

jest.mock("@/utils/budgetStorage", () => ({
  loadBudgetQueue: jest.fn(async () => ({ items: [] })),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) },
}));

describe("recurring load account switch", () => {
  it("does not publish the previous account's plans after an account switch during the expiry write", async () => {
    useRecurringExpensesStore.setState({
      userId: "user-A",
      recurringExpenses: [],
      isLoading: false,
      error: null,
    });

    const load = useRecurringExpensesStore.getState().loadRecurringExpenses();
    // Let the load reach the awaited expiry write, then switch accounts.
    await new Promise((r) => setTimeout(r, 0));
    useRecurringExpensesStore.setState({ userId: "user-B", recurringExpenses: [] });
    releaseUpdate({ data: [{ id: expiredRow.id }], error: null });
    await load;

    expect(useRecurringExpensesStore.getState().recurringExpenses).toEqual([]);
  });
});
