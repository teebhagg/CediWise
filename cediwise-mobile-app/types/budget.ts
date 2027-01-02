// Utilities are treated as part of Needs (v1).
export type BudgetBucket = "needs" | "wants" | "savings";
export type BudgetEngineMode =
  | "recommend_only"
  | "auto_apply_safe_rules"
  | "manual_off";

/** How strictly to block plans that exceed take-home pay. */
export type BudgetEnforcement = "strict" | "flexible";

export type IncomeSourceType = "primary" | "side";

export type IncomeSource = {
  id: string;
  userId: string;
  name: string;
  type: IncomeSourceType;
  amount: number; // monthly gross
  applyDeductions: boolean; // only meaningful for primary
  createdAt: string;
  updatedAt: string;
};

export type BudgetCycle = {
  id: string;
  userId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  paydayDay: number; // 1..31
  needsPct: number; // 0..1
  wantsPct: number; // 0..1
  savingsPct: number; // 0..1
  rolloverFromPrevious: {
    needs: number;
    wants: number;
    savings: number;
  };
  reallocationApplied: boolean;
  reallocationReason?: string | null;
  /** Set only when pay varies. The month is then planned around `incomeTarget`, not income sources. */
  incomeMode?: "variable";
  incomeTarget?: number;
  /** What the person said was left from the month before. Replaces the worked-out amount. */
  carriedInConfirmed?: number | null;
  createdAt: string;
  updatedAt: string;
};

export type CategoryIconName = string; // Lucide icon name, e.g. "Wallet", "ShoppingCart"

export type BudgetCategory = {
  id: string;
  userId: string;
  cycleId: string;
  bucket: BudgetBucket;
  name: string;
  /** Custom icon name (Lucide). Falls back to name-based mapping if null. */
  icon?: CategoryIconName | null;
  limitAmount: number;
  isCustom: boolean;
  parentId?: string | null;
  sortOrder: number;
  suggestedLimit?: number | null;
  isArchived: boolean;
  manualOverride: boolean;
  createdAt: string;
  updatedAt: string;
};

export type BudgetTransaction = {
  id: string;
  userId: string;
  cycleId: string;
  bucket: BudgetBucket;
  categoryId?: string | null;
  amount: number;
  note?: string;
  occurredAt: string; // ISO
  source: "manual" | "sms_webhook";
  /** When set, this transaction represents a payment toward a specific debt */
  debtId?: string | null;
  createdAt: string;
  /** Server row version. Absent until read from a server that versions expenses. */
  version?: number;
};

export type BudgetHistoryCoverage = {
  revision?: string;
  windowStart: string;
  windowEnd: string;
  state: "partial" | "complete" | "stale" | "unverified";
  checkedAt?: string;
};

export type BudgetHistoryStage = {
  generation: number;
  revision: string;
  windowStart: string;
  windowEnd: string;
  cycleIds: string[];
  rows: BudgetTransaction[];
  /** Exact values projected into transactions during this partial scan. */
  projectedRows?: BudgetTransaction[];
  /** Last-known rows replaced by this partial scan, for rollback if it cannot complete. */
  previousRows?: BudgetTransaction[];
  /** Rows introduced only by the partial scan, removed on failed revision validation. */
  insertedIds?: string[];
  /** Setup before and after the partial refresh, used to roll back an incomplete revision. */
  previousSetup?: {
    prefs: BudgetProfilePrefs;
    incomeSources: IncomeSource[];
    cycles: BudgetCycle[];
    categories: BudgetCategory[];
  };
  remoteSetup?: {
    prefs: BudgetProfilePrefs;
    incomeSources: IncomeSource[];
    cycles: BudgetCycle[];
    categories: BudgetCategory[];
  };
  cursor: { value: string; id: string } | null;
  hasMore: boolean;
};

export type BudgetProfilePrefs = {
  paydayDay?: number;
  interests?: string[];
  /** For weighted category allocation */
  lifeStage?: "student" | "young_professional" | "family" | "retiree" | null;
  budgetEngineMode?: BudgetEngineMode;
  /** Block vs warn when category plan exceeds take-home (default strict). */
  budgetEnforcement?: BudgetEnforcement;
  /** Reconcile sheet dismissed for this cycle id (UX only). */
  reconcileSheetDismissedForCycleId?: string;
  lastReconcileBannerDismissedAt?: string;
  /** Overflow amount when banner was dismissed (for re-show rules). */
  lastReconcileBannerDismissedOverflow?: number;
  /** Assign-remaining prompt dismissed for this cycle. */
  assignRemainingSavingsDismissedForCycleId?: string;
  /** When the unassigned-slack nudge was last dismissed. */
  lastUnassignedNudgeDismissedAt?: string;
  /** Cycle created-at used for 7-day unassigned nudge eligibility. */
  unassignedNudgeCycleStartedAt?: string;
};

export type BudgetState = {
  version: 1;
  userId: string;
  /** Monotonic local snapshot token used to reject stale full-state writes. */
  persistenceRevision?: number;
  prefs: BudgetProfilePrefs;
  incomeSources: IncomeSource[];
  cycles: BudgetCycle[];
  categories: BudgetCategory[];
  transactions: BudgetTransaction[];
  historyCoverage?: BudgetHistoryCoverage;
  /** Atomic, resumable page-fill metadata stored with the per-user state. */
  historyStage?: BudgetHistoryStage | null;
  /** IDs already confirmed as server-owned at a stable history revision. */
  historyConfirmedIds?: string[];
  updatedAt: string;
};

// New types for enhanced personalization
export type RecurringExpenseFrequency =
  | "weekly"
  | "bi_weekly"
  | "monthly"
  | "quarterly"
  | "annually";

export type RecurringExpense = {
  id: string;
  userId: string;
  name: string;
  amount: number;
  frequency: RecurringExpenseFrequency;
  bucket: BudgetBucket;
  categoryId?: string | null;
  startDate: string; // YYYY-MM-DD
  endDate?: string | null; // YYYY-MM-DD
  isActive: boolean;
  autoAllocate: boolean;
  createdAt: string;
  updatedAt: string;
  /** Server-owned optimistic concurrency token; absent only in legacy local caches. */
  version?: number;
};

export type Debt = {
  id: string;
  userId: string;
  name: string;
  totalAmount: number;
  remainingAmount: number;
  monthlyPayment: number;
  interestRate?: number | null;
  loanType?: DebtLoanType;
  interestRatePeriod?: DebtInterestRatePeriod;
  quotedTotalRepayable?: number | null;
  termCount?: number | null;
  termUnit?: DebtTermUnit | null;
  repaymentFrequency?: DebtRepaymentFrequency;
  scheduledPaymentAmount?: number | null;
  nextPaymentDate?: string | null;
  prepaymentTreatment?: DebtPrepaymentTreatment;
  startDate: string; // YYYY-MM-DD
  targetPayoffDate?: string | null; // YYYY-MM-DD
  isActive: boolean;
  categoryId?: string | null;
  /** Cycle where overspend occurred (when created from deficit flow) */
  sourceCycleId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DebtLoanType =
  | "unspecified"
  | "reducing_balance"
  | "flat_rate"
  | "fixed_total";
export type DebtInterestRatePeriod = "monthly" | "annual" | "unknown";
export type DebtTermUnit = "days" | "weeks" | "months" | "years" | "unknown";
export type DebtRepaymentFrequency =
  | "daily"
  | "weekly"
  | "biweekly"
  | "twice_monthly"
  | "monthly"
  | "quarterly"
  | "other"
  | "unknown";
export type DebtPrepaymentTreatment =
  | "reduces_cost"
  | "does_not_reduce_total"
  | "not_allowed"
  | "unknown";

export type DebtPayment = {
  id: string;
  userId: string;
  debtId: string;
  amount: number;
  remainingBefore: number | null;
  remainingAfter: number | null;
  interestRateAtPayment: number | null;
  budgetTransactionId: string;
  cycleId: string;
  categoryId: string | null;
  occurredAt: string;
  createdAt: string;
  source: "app" | "legacy";
  isPending: boolean;
  /** False when a saved intent is awaiting rejection because its balance projection became invalid. */
  isBalanceProjected?: boolean;
  syncError?: string;
  voidedAt?: string | null;
  isVoidPending?: boolean;
  voidSyncError?: string;
};

export type LifeStage = "student" | "young_professional" | "family" | "retiree";
export type IncomeFrequency = "weekly" | "bi_weekly" | "monthly";
export type SpendingStyle = "conservative" | "moderate" | "liberal";
export type FinancialPriority =
  | "debt_payoff"
  | "savings_growth"
  | "lifestyle"
  | "balanced";

export type BudgetTemplate = {
  id: string;
  name: string;
  description: string;
  targetAudience: string;
  lifeStage?: LifeStage | null;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  recommendedCategories: {
    needs: string[];
    wants: string[];
    savings: string[];
  };
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
};

export type SpendingTrend = "increasing" | "stable" | "decreasing";

export type SpendingPattern = {
  id: string;
  userId: string;
  categoryId: string;
  cycleId: string;
  avgSpent: number;
  trend: SpendingTrend;
  variance: number;
  lastCalculatedAt: string;
  createdAt: string;
  updatedAt: string;
};

export type ActivityLogActionType =
  | "category_added"
  | "category_limit_updated"
  | "transaction_added";

export type ActivityLogEntityType = "category" | "transaction";

export type UserActivityLogEntry = {
  id: string;
  userId: string;
  cycleId?: string | null;
  actionType: ActivityLogActionType;
  entityType: ActivityLogEntityType;
  entityId?: string | null;
  intendedAmount: number;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type BudgetAdjustmentType =
  | "vitals_change"
  | "manual"
  | "auto_reallocation"
  | "template_applied"
  | "rollover"
  | "income_change"
  | "category_change";

export type BudgetAdjustment = {
  id: string;
  userId: string;
  cycleId?: string | null;
  adjustmentType: BudgetAdjustmentType;
  changes: Record<string, unknown>;
  reason?: string | null;
  createdAt: string;
};

// Extended profile preferences
export type ExtendedBudgetProfilePrefs = BudgetProfilePrefs & {
  lifeStage?: LifeStage | null;
  dependentsCount: number;
  incomeFrequency: IncomeFrequency;
  spendingStyle?: SpendingStyle | null;
  financialPriority?: FinancialPriority | null;
  enableAutoReallocation: boolean;
  rolloverEnabled: boolean;
  budgetEngineMode?: BudgetEngineMode;
};

export type BudgetMutationKind =
  | "upsert_profile"
  | "upsert_income_source"
  | "upsert_cycle"
  | "upsert_category"
  | "insert_transaction"
  | "update_transaction"
  | "delete_transaction"
  | "delete_category"
  | "delete_income_source"
  | "reset_budget"
  | "insert_recurring_expense"
  | "update_recurring_expense"
  | "delete_recurring_expense"
  | "insert_debt"
  | "update_debt"
  | "delete_debt"
  | "record_debt_payment"
  | "void_debt_payment"
  | "apply_template"
  | "apply_reallocation"
  | "log_budget_adjustment"
  | "archive_category"
  | "update_category_limit"
  // SME Ledger mutations
  | "sme_upsert_profile"
  | "sme_upsert_category"
  | "sme_delete_category"
  | "sme_insert_transaction"
  | "sme_update_transaction"
  | "sme_delete_transaction"
  | "insert_vault_deposit"
  | "update_vault_deposit";

/** Wealth Vault: immutable ledger (initial + cycle-end surplus only). */
export type VaultDepositSource = "initial" | "cycle_rollover";

export type VaultDeposit = {
  id: string;
  userId: string;
  source: VaultDepositSource;
  amount: number;
  sourceCycleId?: string | null;
  note?: string | null;
  depositedAt: string;
  createdAt: string;
};

export type VaultSparklinePoint = { date: string; cumulativeTotal: number };

export type VaultSummary = {
  totalBalance: number;
  initialBalance: number;
  totalFromRollovers: number;
  depositCount: number;
  deposits: VaultDeposit[];
  lastDepositAt: string | null;
  sparklinePoints: VaultSparklinePoint[];
};

export type BudgetMutation = {
  id: string;
  userId: string;
  createdAt: string; // ISO
  kind: BudgetMutationKind;
  payload: Record<string, unknown>;
  retryCount: number;
  lastAttemptAt?: string;
  lastError?: string;
  terminalOutcome?: "not_found" | "conflict";
};

/** Durable, replayable intent for an owner-scoped transaction/category write. */
export type BudgetMutationIntent = {
  intentUuid: string;
  userId: string;
  entity: "transaction" | "category";
  operation: "create" | "update" | "delete";
  recordId: string;
  /** Immutable database-shaped row payload; delete intents use an empty payload. */
  payload: Record<string, unknown>;
  state: "pending" | "unresolved";
};

export type BudgetQueue = {
  version: 1;
  userId: string;
  items: BudgetMutation[];
  updatedAt: string;
};

// Extended budget state
export type ExtendedBudgetState = BudgetState & {
  recurringExpenses: RecurringExpense[];
  debts: Debt[];
  spendingPatterns: SpendingPattern[];
  adjustments: BudgetAdjustment[];
};

export type DraftBudgetTransaction = {
  tempId: string;
  cycleId?: string;
  bucket: BudgetBucket;
  categoryId?: string | null;
  amount: number;
  note?: string | null;
  occurredAt?: string;
};
