const CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  sending: "Not finished",
  sent: "Sent",
  failed: "Failed",
  partial_failed: "Partly failed",
};

const DELIVERY_STATUS_LABELS: Record<string, string> = {
  queued: "Waiting",
  sent: "Sent",
  failed: "Failed",
  bounced: "Bounced",
  complained: "Marked as spam",
  suppressed: "Skipped",
};

export const campaignStatusLabel = (status: string) => CAMPAIGN_STATUS_LABELS[status] ?? status;
export const deliveryStatusLabel = (status: string) => DELIVERY_STATUS_LABELS[status] ?? status;

export function formatAccraTime(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    timeZone: "Africa/Accra",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatAccraDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", { timeZone: "Africa/Accra", dateStyle: "medium" });
}

/** "general_update" becomes "General update". */
export const readable = (key: string | null) => {
  const words = (key ?? "").replaceAll("_", " ").replace(/\bsms\b/g, "SMS");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
