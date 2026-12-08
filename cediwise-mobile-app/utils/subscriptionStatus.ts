export type SubscriptionDisplayState = {
  label: string;
  recoveryAction: string;
};

const RENEWING_SOON_MS = 7 * 24 * 60 * 60 * 1000;

export function getSubscriptionDisplayState(input: {
  status: string | null | undefined;
  cancelAtPeriodEnd: boolean;
  periodEnd: string | null | undefined;
  paymentPreference?: string | null;
  now?: number;
}): SubscriptionDisplayState {
  const status = input.status?.toLowerCase();
  const periodEnd = input.periodEnd ? Date.parse(input.periodEnd) : Number.NaN;
  const now = input.now ?? Date.now();

  if (status === "trial") return { label: "Free trial", recoveryAction: "No payment is due during your trial." };
  if (status === "pending_payment") return { label: "Payment pending", recoveryAction: "Your payment is being checked. If you have paid, refresh to confirm access." };
  if (status === "grace_period") return { label: "In grace period", recoveryAction: "Complete the renewal payment to restore full access." };
  if (status === "expired") return { label: "Expired", recoveryAction: "Choose a plan to restore paid access." };
  if (status === "canceled" || status === "cancelled" || input.cancelAtPeriodEnd) {
    return input.cancelAtPeriodEnd
      ? { label: "Cancelled at period end", recoveryAction: "Choose a plan before access ends to continue without interruption." }
      : { label: "Cancelled", recoveryAction: "Choose a plan to restart your subscription." };
  }
  if (status === "active" && Number.isFinite(periodEnd) && periodEnd > now && periodEnd - now <= RENEWING_SOON_MS) {
    if (input.paymentPreference === "momo") return { label: "MoMo renewal due soon", recoveryAction: "Make your MoMo renewal payment by the date shown to keep access." };
    return { label: "Renewal due soon", recoveryAction: "Complete the renewal payment by the date shown to keep access." };
  }
  if (status === "active") return { label: "Active", recoveryAction: "Your subscription is active." };
  return { label: "Status unavailable", recoveryAction: "Refresh your subscription details to check the latest status." };
}
