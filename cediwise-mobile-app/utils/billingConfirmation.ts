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
