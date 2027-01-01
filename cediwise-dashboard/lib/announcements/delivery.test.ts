import { describe, expect, it, vi } from "vitest";
import {
  classifyExpoReceipts,
  classifyExpoResponse,
  isSafeToResumeAnnouncementDelivery,
  isCanonicalAnnouncementCampaignId,
  isVersionAtLeast,
  claimAnnouncementRowsSequentially,
  prepareAnnouncementDeliveryUpdate,
  selectClaimedAnnouncementRows,
  preserveAnnouncementSentAt,
  shouldCreateLegacyAnnouncementSnapshot,
  shouldOfferAnnouncementResume,
  summarizeAnnouncementDeliveries,
} from "../../../supabase/functions/_shared/announcement-delivery";

describe("Expo ticket outcomes", () => {
  it("labels a successful ticket as provider accepted, not device delivered", () => {
    expect(classifyExpoResponse(200, { data: [{ status: "ok", id: "ticket-1" }] }, 1)).toEqual([
      {
        status: "accepted",
        providerTicketId: "ticket-1",
        errorCode: null,
        errorMessage: null,
      },
    ]);
  });

  it("keeps malformed, short, and server-error responses unknown for every missing ticket", () => {
    expect(classifyExpoResponse(200, { data: [{ status: "ok" }] }, 2).map((item) => item.status)).toEqual([
      "accepted",
      "unknown",
    ]);
    expect(classifyExpoResponse(502, {}, 2).map((item) => item.status)).toEqual([
      "unknown",
      "unknown",
    ]);
  });

  it("redacts provider messages and only preserves safe provider error codes", () => {
    expect(
      classifyExpoResponse(
        200,
        { data: [{ status: "error", message: "raw sensitive text", details: { error: "DeviceNotRegistered" } }] },
        1,
      ),
    ).toEqual([
      {
        status: "rejected",
        providerTicketId: null,
        errorCode: "DeviceNotRegistered",
        errorMessage: "Push provider rejected this device.",
      },
    ]);
  });
});

describe("Expo receipts", () => {
  it("reads each receipt, leaves out the ones that are not ready, and hides provider text", () => {
    const receipts = classifyExpoReceipts({ data: {
      a: { status: "ok" },
      b: { status: "error", message: "raw sensitive text", details: { error: "DeviceNotRegistered" } },
      c: { status: "error", message: "raw" },
    } });
    expect(receipts.get("a")).toEqual({ status: "ok", errorCode: null });
    expect(receipts.get("b")).toEqual({ status: "error", errorCode: "DeviceNotRegistered" });
    expect(receipts.get("c")).toEqual({ status: "error", errorCode: "provider_rejected" });
    expect(receipts.has("d")).toBe(false);
  });

  it("rejects an unreadable response instead of treating every receipt as missing", () => {
    expect(() => classifyExpoReceipts({ errors: [{ code: "UNAUTHORIZED" }] })).toThrow();
  });
});

describe("app version comparison", () => {
  it.each([
    ["1.0", "1", true],
    ["1", "1.0.0", true],
    ["0.10.0", "0.9.9", true],
    ["0.4.0", "0.4.1", false],
    ["0.9", "1", false],
    ["beta", "1", false],
    [null, "1", false],
  ])("%s is at least %s: %s", (version, minimum, expected) => {
    expect(isVersionAtLeast(version, minimum)).toBe(expected);
  });
});

describe("announcement delivery aggregation", () => {
  it("accepts canonical PostgreSQL UUIDs regardless of RFC version bits", () => {
    expect(isCanonicalAnnouncementCampaignId("00000000-0000-0000-0000-000000000000")).toBe(true);
    expect(isCanonicalAnnouncementCampaignId("not-a-uuid")).toBe(false);
  });

  it("preserves publication time and sets it after an attempted zero-acceptance outcome", () => {
    const previous = "2026-01-02T03:04:05.000Z";
    expect(preserveAnnouncementSentAt(previous, "2026-12-11T00:00:00.000Z", 0)).toBe(previous);
    expect(preserveAnnouncementSentAt(null, "2026-12-11T00:00:00.000Z", 1)).toBe("2026-12-11T00:00:00.000Z");
    expect(preserveAnnouncementSentAt(null, "2026-12-11T00:00:00.000Z", 0)).toBeNull();
  });
  it("resumes only devices known not to have been submitted", () => {
    expect(isSafeToResumeAnnouncementDelivery("pending")).toBe(true);
    for (const status of ["sending", "accepted", "rejected", "unknown", "skipped", "success", "error"]) {
      expect(isSafeToResumeAnnouncementDelivery(status)).toBe(false);
    }
  });

  it("only builds a fallback snapshot for campaigns explicitly marked legacy", () => {
    expect(shouldCreateLegacyAnnouncementSnapshot(0, "all", null)).toBe(true);
    expect(shouldCreateLegacyAnnouncementSnapshot(0, "single_user", null)).toBe(true);
    expect(shouldCreateLegacyAnnouncementSnapshot(0, "single_user", "new-campaign-key")).toBe(false);
    expect(shouldCreateLegacyAnnouncementSnapshot(0, "selected_group", null)).toBe(false);
    expect(shouldCreateLegacyAnnouncementSnapshot(1, "all", null)).toBe(false);
  });

  it("uses full row identity and expected status for a sparse delivery update", () => {
    expect(prepareAnnouncementDeliveryUpdate("campaign-1", {
      id: "delivery-1",
      from_status: "pending",
      status: "sending",
      attempt_count: 1,
    })).toEqual({
      campaignId: "campaign-1",
      deliveryId: "delivery-1",
      expectedStatus: "pending",
      patch: { status: "sending", attempt_count: 1 },
    });
  });

  it("submits only deliveries returned by the atomic pending claim", () => {
    const candidates = [
      { delivery: { id: "delivery-a" }, token: "token-a" },
      { delivery: { id: "delivery-b" }, token: "token-b" },
    ];
    expect(selectClaimedAnnouncementRows(candidates, ["delivery-a"])).toEqual([candidates[0]]);
    // A competing worker that claimed no pending row cannot submit the candidate batch.
    expect(selectClaimedAnnouncementRows(candidates, [])).toEqual([]);
  });

  it("records each successful claim before a later claim error and stops the batch", async () => {
    const recorded: string[] = [];
    const claimOne = vi.fn(async (id: string) => {
      if (id === "row-b") throw new Error("ambiguous database response");
      return { id };
    });
    await expect(claimAnnouncementRowsSequentially(["row-a", "row-b", "row-c"], claimOne, (claim) => {
      recorded.push(claim.id);
    })).rejects.toThrow("ambiguous database response");
    expect(recorded).toEqual(["row-a"]);
    expect(claimOne).toHaveBeenCalledTimes(2);
  });

  it("offers stale worker recovery even if no pending rows remain", () => {
    expect(shouldOfferAnnouncementResume("sending", 0, true)).toBe(true);
    expect(shouldOfferAnnouncementResume("queued", 1, false)).toBe(true);
    expect(shouldOfferAnnouncementResume("partial", 1, false)).toBe(true);
    expect(shouldOfferAnnouncementResume("sending", 1, false)).toBe(false);
    expect(shouldOfferAnnouncementResume("sent", 0, false)).toBe(false);
  });

  it("keeps pending campaigns recoverable instead of declaring them complete", () => {
    expect(summarizeAnnouncementDeliveries([{ status: "pending", attemptCount: 0 }])).toMatchObject({
      campaignStatus: "partial",
      pendingCount: 1,
      attemptedCount: 0,
    });
  });

  it("reports partial and unknown campaigns without retrying ambiguous outcomes", () => {
    expect(
      summarizeAnnouncementDeliveries([
        { status: "accepted", attemptCount: 1 },
        { status: "rejected", attemptCount: 1 },
        { status: "unknown", attemptCount: 1 },
        { status: "skipped", attemptCount: 0 },
      ]),
    ).toEqual({
      attemptedCount: 3,
      acceptedCount: 1,
      rejectedCount: 1,
      skippedCount: 1,
      unknownCount: 1,
      pendingCount: 0,
      sendingCount: 0,
      campaignStatus: "partial",
    });
    expect(
      summarizeAnnouncementDeliveries([{ status: "unknown", attemptCount: 1 }]).campaignStatus,
    ).toBe("unknown");
  });
});
