import { AppDialog } from "@/components/AppDialog";

type CancelPlanDialogProps = {
  visible: boolean;
  paymentPreference: string | null;
  effectiveDate: string | null;
  isInGracePeriod: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function CancelPlanDialog({
  visible,
  paymentPreference,
  effectiveDate,
  isInGracePeriod,
  loading = false,
  onClose,
  onConfirm,
}: CancelPlanDialogProps) {
  const date = formatDate(effectiveDate);
  const isCard = paymentPreference === "card";
  const isMobileMoney = paymentPreference === "momo";
  const methodIsUnknown = !isCard && !isMobileMoney;
  const title = methodIsUnknown
    ? "We can't confirm your payment method"
    : isCard ? "Continue to Paystack?" : isInGracePeriod ? "Stop my plan?" : "Cancel plan?";
  const description = methodIsUnknown
    ? "Your plan has not changed. We can't confirm whether it will renew. Contact support to check your billing before cancelling."
    : isCard
    ? `Your plan has not been cancelled yet. Finish on Paystack to stop future card charges.${date ? ` Your paid access continues until ${date}.` : ""} Your saved data stays when you move to Free.`
    : isInGracePeriod && isMobileMoney
      ? `You don't owe anything. Your plan stops on ${date ?? "the end of your grace period"}, then you move to Free. Your data stays.`
      : `Your paid plan stays active${date ? ` until ${date}` : " through the current period"}. Then you move to Free. Your saved data stays. Mobile Money is paid again manually each period.`;

  return (
    <AppDialog
      visible={visible}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={title}
      description={description}
      primaryLabel={isCard ? "Open Paystack" : isInGracePeriod ? "Stop my plan" : "Cancel plan"}
      primaryButtonClassName={isCard ? "bg-emerald-500" : "bg-danger"}
      primaryLabelClassName={isCard ? "text-slate-950" : "text-danger-foreground"}
      primaryDisabled={methodIsUnknown || !date}
      onPrimary={onConfirm}
      secondaryLabel="Not now"
      onSecondary={onClose}
      onDismiss={onClose}
      loading={loading}
    />
  );
}
