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

export function isCanonicalAnnouncementCampaignId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function preserveAnnouncementSentAt(
  previousSentAt: string | null,
  now: string,
  attemptedCount: number,
): string | null {
  return previousSentAt ?? (attemptedCount > 0 ? now : null);
}

export function isSafeToResumeAnnouncementDelivery(status: string): status is "pending" {
  return status === "pending";
}

export function shouldCreateLegacyAnnouncementSnapshot(
  snapshotVersion: number,
  audienceType: string,
  idempotencyKey: string | null,
): boolean {
  return snapshotVersion === 0 && idempotencyKey === null && audienceType !== "selected_group";
}

export function prepareAnnouncementDeliveryUpdate(
  campaignId: string,
  row: Record<string, unknown>,
) {
  const { id, from_status: expectedStatus, ...patch } = row;
  return { campaignId, deliveryId: id, expectedStatus, patch };
}

export function shouldOfferAnnouncementResume(status: string, pendingCount: number, staleSending: boolean): boolean {
  return staleSending || (pendingCount > 0 && ["queued", "partial", "unknown", "failed"].includes(status));
}

export function selectClaimedAnnouncementRows<T extends { delivery: { id: string } }>(
  candidates: T[],
  claimedIds: string[],
): T[] {
  const claimed = new Set(claimedIds);
  return candidates.filter(({ delivery }) => claimed.has(delivery.id));
}

export async function claimAnnouncementRowsSequentially<T, C>(
  rows: T[],
  claimOne: (row: T) => Promise<C | null>,
  onClaimed: (claim: C) => void,
): Promise<C[]> {
  const claims: C[] = [];
  for (const row of rows) {
    const claim = await claimOne(row);
    if (claim) {
      claims.push(claim);
      onClaimed(claim);
    }
  }
  return claims;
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
  const pendingCount = deliveries.filter((row) => row.status === "pending").length;
  const sendingCount = deliveries.filter((row) => row.status === "sending").length;
  const attemptedCount = deliveries.filter((row) => row.attemptCount > 0).length;

  let campaignStatus: "sent" | "partial" | "failed" | "unknown";
  if (pendingCount > 0) campaignStatus = "partial";
  else if (sendingCount > 0) campaignStatus = "partial";
  else if (unknownCount > 0 && acceptedCount === 0) campaignStatus = "unknown";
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
    pendingCount,
    sendingCount,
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
