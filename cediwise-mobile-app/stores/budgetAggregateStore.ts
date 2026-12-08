import { create } from "zustand";

import type { BudgetCycleAggregate } from "../utils/budgetAggregateApi";
import type { BudgetAggregateState } from "../utils/budgetAggregateState";

export type CycleAggregates = Record<string, BudgetAggregateState<BudgetCycleAggregate>>;

export const NO_CYCLE_AGGREGATES: CycleAggregates = {};

type BudgetAggregateStore = {
  /** Account the totals belong to; readers must ignore other accounts' values. */
  userId: string | null;
  cycleAggregates: CycleAggregates;
  reset: (userId: string | null) => void;
  setCycleAggregates: (
    next: CycleAggregates | ((previous: CycleAggregates) => CycleAggregates),
  ) => void;
};

export const useBudgetAggregateStore = create<BudgetAggregateStore>((set) => ({
  userId: null,
  cycleAggregates: NO_CYCLE_AGGREGATES,
  reset: (userId) => set({ userId, cycleAggregates: NO_CYCLE_AGGREGATES }),
  setCycleAggregates: (next) =>
    set((current) => ({
      cycleAggregates: typeof next === "function" ? next(current.cycleAggregates) : next,
    })),
}));
