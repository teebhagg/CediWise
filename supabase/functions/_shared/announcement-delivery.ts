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

const APP_VERSION = /^\d{1,6}(?:\.\d{1,6}){0,3}$/;

/** Missing parts count as zero, as in the database's app_version_parts: 1 equals 1.0.0. */
export function isVersionAtLeast(version: string | null, minimum: string): boolean {
  if (!version || !APP_VERSION.test(version) || !APP_VERSION.test(minimum)) return false;
  const left = version.split(".").map(Number);
  const right = minimum.split(".").map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
}

/** Expo suggests waiting 15 minutes, and deletes receipts after 24 hours. */
export const RECEIPT_MIN_AGE_MS = 15 * 60 * 1000;
export const RECEIPT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Receipts by ticket ID. Expo leaves out tickets whose receipt is not ready. */
export function classifyExpoReceipts(payload: unknown): Map<string, { status: "ok" | "error"; errorCode: string | null }> {
  if (!isRecord(payload) || !isRecord(payload.data)) throw new Error("Expo receipt response was not readable");
  const receipts = new Map<string, { status: "ok" | "error"; errorCode: string | null }>();
  for (const [ticketId, receipt] of Object.entries(payload.data)) {
    if (!isRecord(receipt)) continue;
    if (receipt.status === "ok") receipts.set(ticketId, { status: "ok", errorCode: null });
    else if (receipt.status === "error") {
      const details = isRecord(receipt.details) ? receipt.details : null;
      receipts.set(ticketId, { status: "error", errorCode: safeErrorCode(details?.error) });
    }
  }
  return receipts;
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
