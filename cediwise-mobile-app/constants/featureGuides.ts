export type WhatsNewEntry = {
  /** Stable ID, saved against the account. Never reuse one. */
  key: string;
  /** Raise to announce a changed feature again to people who already saw it. */
  revision: number;
  /** App version that introduced it. Set this to the version it ships in. */
  version: string;
  title: string;
  body: string;
  route: string;
};

export const BATCH_EXPENSE_FEATURE_GUIDE: WhatsNewEntry = {
  key: "batch-expense-entry",
  revision: 1,
  version: "0.3.2",
  title: "Add several expenses at once",
  body: "Enter a group of expenses together and review them before saving.",
  route: "/feature-guides/batch-expenses",
};

export const MOMO_IMPORT_FEATURE: WhatsNewEntry = {
  key: "momo-import",
  revision: 1,
  version: "0.3.2",
  title: "Import MoMo expenses",
  body: "Add expenses from your mobile money messages. You check each one before it is saved.",
  route: "/profile/import-sms",
};

/** Draft copy for the next release (0.3.3). Owner to approve wording before shipping. */
export const SAVINGS_VAULT_FEATURE: WhatsNewEntry = {
  key: "savings-vault",
  revision: 1,
  version: "0.3.3",
  title: "Savings Vault",
  body: "See what you have set aside: your starting balance plus cycle-end surpluses.",
  route: "/vault",
};

export const OFFLINE_DEBT_PAYMENTS_FEATURE: WhatsNewEntry = {
  key: "offline-debt-payments",
  revision: 1,
  version: "0.3.3",
  title: "Debt payments work offline",
  body: "Record a payment without signal. It is saved on this device and syncs when you reconnect.",
  route: "/debt-dashboard",
};

export const PLANS_AND_TRIAL_FEATURE: WhatsNewEntry = {
  key: "plans-and-trial",
  revision: 1,
  version: "0.3.3",
  title: "Plans and free trial",
  body: "See what each plan includes and how your free trial works.",
  route: "/upgrade",
};

export const SME_LEDGER_FEATURE: WhatsNewEntry = {
  key: "sme-ledger",
  revision: 1,
  version: "0.3.3",
  title: "SME Ledger",
  body: "Track sales and expenses for your business, with VAT estimates and reports.",
  route: "/sme",
};

/**
 * Newest first. Add an entry (and its screen) to announce a feature. Accounts
 * that finish setup afterwards never see it as new.
 */
export const WHATS_NEW_ENTRIES: readonly WhatsNewEntry[] = [
  SAVINGS_VAULT_FEATURE,
  OFFLINE_DEBT_PAYMENTS_FEATURE,
  PLANS_AND_TRIAL_FEATURE,
  SME_LEDGER_FEATURE,
  MOMO_IMPORT_FEATURE,
  BATCH_EXPENSE_FEATURE_GUIDE,
];
