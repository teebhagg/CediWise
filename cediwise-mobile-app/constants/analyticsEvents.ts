/**
 * PostHog event names — keep in sync with product analytics taxonomy.
 * Payloads must stay non-sensitive (no tokens, no full payment amounts).
 */
export const ANALYTICS_EVENTS = {
  authLoginCompleted: "auth_login_completed",
  budgetSyncFailed: "budget_sync_failed",
  incomePaymentSaved: "income_payment_saved",
  literacyLessonCompleted: "literacy_lesson_completed",
  moneyProjectStep: "money_project_step",
  namePromptCompleted: "name_prompt_completed",
  namePromptShown: "name_prompt_shown",
  namePromptSkipped: "name_prompt_skipped",
  nameSaved: "name_saved",
  paystackCheckoutCancelled: "paystack_checkout_cancelled",
  subscriptionFetchFailed: "subscription_fetch_failed",
} as const;
