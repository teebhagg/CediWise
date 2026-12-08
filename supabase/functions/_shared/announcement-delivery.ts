export type NewAnnouncementDeliveryStatus =
  | "pending"
  | "sending"
  | "accepted"
  | "rejected"
  | "unknown"
  | "skipped";

export type ExpoDeliveryOutcome = {
  status: "accepted" | "rejected" | "unknown";
  providerTicketId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
};

export function isSafeToResumeAnnouncementDelivery(status: string): status is "pending" {
  return status === "pending";
}

export function classifyExpoResponse(
  httpStatus: number,
  payload: unknown,
  expectedCount: number,
): ExpoDeliveryOutcome[] {
  if (httpStatus >= 500 || httpStatus <= 0) {
    return Array.from({ length: expectedCount }, () => unknownOutcome());
  }
  if (httpStatus < 200 || httpStatus >= 300) {
    return Array.from({ length: expectedCount }, () => ({
      status: "rejected" as const,
      providerTicketId: null,
      errorCode: `expo_http_${httpStatus}`,
      errorMessage: "Push provider rejected the request.",
    }));
  }

  const tickets = isRecord(payload) && Array.isArray(payload.data) ? payload.data : null;
  if (!tickets) return Array.from({ length: expectedCount }, () => unknownOutcome());

  return Array.from({ length: expectedCount }, (_, index) => {
    const ticket = tickets[index];
    if (!isRecord(ticket)) return unknownOutcome();
    if (ticket.status === "ok") {
      return {
        status: "accepted" as const,
        providerTicketId: typeof ticket.id === "string" ? ticket.id : null,
        errorCode: null,
        errorMessage: null,
      };
    }
    if (ticket.status === "error") {
      const details = isRecord(ticket.details) ? ticket.details : null;
      return {
        status: "rejected" as const,
        providerTicketId: null,
        errorCode: safeErrorCode(details?.error),
        errorMessage: "Push provider rejected this device.",
      };
    }
    return unknownOutcome();
  });
}

export function summarizeAnnouncementDeliveries(
  deliveries: Array<{ status: NewAnnouncementDeliveryStatus; attemptCount: number }>,
) {
  const acceptedCount = deliveries.filter((row) => row.status === "accepted").length;
  const rejectedCount = deliveries.filter((row) => row.status === "rejected").length;
  const skippedCount = deliveries.filter((row) => row.status === "skipped").length;
  const unknownCount = deliveries.filter((row) => row.status === "unknown").length;
  const attemptedCount = deliveries.filter((row) => row.attemptCount > 0).length;

  let campaignStatus: "sent" | "partial" | "failed" | "unknown";
  if (unknownCount > 0 && acceptedCount === 0) campaignStatus = "unknown";
  else if (acceptedCount > 0 && rejectedCount + skippedCount + unknownCount > 0) {
    campaignStatus = "partial";
  } else if (acceptedCount > 0) campaignStatus = "sent";
  else campaignStatus = "failed";

  return {
    attemptedCount,
    acceptedCount,
    rejectedCount,
    skippedCount,
    unknownCount,
    campaignStatus,
  };
}

function unknownOutcome(): ExpoDeliveryOutcome {
  return {
    status: "unknown",
    providerTicketId: null,
    errorCode: "provider_outcome_unknown",
    errorMessage: "The provider response could not confirm acceptance or rejection.",
  };
}

function safeErrorCode(value: unknown): string {
  if (typeof value !== "string") return "provider_rejected";
  return /^[a-z0-9_-]{1,80}$/i.test(value) ? value : "provider_rejected";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
