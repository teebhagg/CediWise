export function canClearPriceConfirmationAfterCheckout(input: {
  confirmationKind: string;
  confirmationUserId: string;
  currentUserId: string | null;
  checkoutStarted: boolean;
}): boolean {
  return input.confirmationKind === "price" &&
    input.checkoutStarted &&
    input.currentUserId === input.confirmationUserId;
}

export type SecondaryConfirmationAction = "clear_pending" | "hide_keep_pending" | "release";

export function getSecondaryConfirmationAction(
  confirmationKind: string,
  isConnected: boolean | null,
): SecondaryConfirmationAction {
  if (confirmationKind === "cadence") return "clear_pending";
  return isConnected === true ? "release" : "hide_keep_pending";
}

export function shouldRestorePendingConfirmation(
  currentUserId: string | null,
  pendingConfirmationUserId: string | null,
): boolean {
  return currentUserId !== null && currentUserId !== pendingConfirmationUserId;
}

export function shouldShowRestoredConfirmation(
  pendingReference: string,
  dismissedReference: string | null,
): boolean {
  return pendingReference !== dismissedReference;
}

export function getConfirmationPlanRowKey(planKey: string): string | null {
  const match = /^(budget|sme)_(monthly|quarterly|yearly)$/.exec(planKey);
  return match ? `${match[1]}_monthly` : null;
}
