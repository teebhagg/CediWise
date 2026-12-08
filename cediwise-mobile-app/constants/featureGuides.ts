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

/**
 * Newest first. Add an entry (and its screen) to announce a feature. Accounts
 * that finish setup afterwards never see it as new.
 */
export const WHATS_NEW_ENTRIES: readonly WhatsNewEntry[] = [
  MOMO_IMPORT_FEATURE,
  BATCH_EXPENSE_FEATURE_GUIDE,
];
