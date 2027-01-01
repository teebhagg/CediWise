export const SUPPORT_CASE_STATUSES = [
  "open",
  "in_progress",
  "waiting",
  "resolved",
  "closed",
] as const;

export const SUPPORT_CASE_PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export const SUPPORT_CASE_REASON_CODES = [
  "support_request",
  "billing_question",
  "account_access",
  "technical_issue",
  "feature_question",
  "data_request",
  "other",
] as const;

export const SUPPORT_CASE_REASON_LABELS: Record<(typeof SUPPORT_CASE_REASON_CODES)[number], string> = {
  support_request: "Support request",
  billing_question: "Billing question",
  account_access: "Account access",
  technical_issue: "Technical issue",
  feature_question: "Feature question",
  data_request: "Data request",
  other: "Other",
};

export const SUPPORT_CASE_NOTE_MAX_LENGTH = 2000;
