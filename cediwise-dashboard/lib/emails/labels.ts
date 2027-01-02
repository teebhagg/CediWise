/** The dashboard shows three states for an email: Pending, Sent or Failed. The reason is shown beside Failed. */
const EMAIL_CAMPAIGN_LABELS: Record<string, string> = {
  queued: "Pending",
  sending: "Pending",
  sent: "Sent",
  failed: "Failed",
  partial_failed: "Partly failed",
};

const CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  sending: "Not finished",
  sent: "Sent",
  failed: "Failed",
  partial_failed: "Partly failed",
};

const DELIVERY_STATUS_LABELS: Record<string, string> = {
  queued: "Pending",
  sent: "Sent",
  failed: "Failed",
  bounced: "Failed",
  complained: "Failed",
  suppressed: "Failed",
};

const FAILURE_REASONS: Record<string, string> = {
  bounced: "The address rejected the email (bounced).",
  complained: "This person marked the email as spam.",
  suppressed: "Not sent: this person can't be emailed.",
};

export const campaignStatusLabel = (status: string) => CAMPAIGN_STATUS_LABELS[status] ?? status;
export const emailStatusLabel = (status: string) => EMAIL_CAMPAIGN_LABELS[status] ?? status;
export const deliveryStatusLabel = (status: string) => DELIVERY_STATUS_LABELS[status] ?? status;

/** Why an email did not arrive, or null when nothing went wrong. */
export function deliveryProblem(row: { delivery_status: string; error_message: string | null }) {
  const reason = FAILURE_REASONS[row.delivery_status];
  if (row.delivery_status === "suppressed") return row.error_message ?? reason;
  if (reason) return row.error_message ? `${reason} ${row.error_message}` : reason;
  return row.delivery_status === "failed" ? row.error_message ?? "No reason was recorded." : null;
}

/** "3 Jan 2027 at 12:00 am", in Ghana time. */
export function formatResumeTime(value: string) {
  const time = new Date(value).toLocaleTimeString("en-GB", { timeZone: "Africa/Accra", hour: "numeric", minute: "2-digit", hour12: true });
  // en-GB writes midnight as 0:00 am.
  return `${formatAccraDate(value)} at ${time.replace(/^0:/, "12:")}`;
}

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
