import { describe, expect, it } from "vitest";
import {
  classifyExpoResponse,
  isSafeToResumeAnnouncementDelivery,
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

describe("announcement delivery aggregation", () => {
  it("resumes only devices known not to have been submitted", () => {
    expect(isSafeToResumeAnnouncementDelivery("pending")).toBe(true);
    for (const status of ["sending", "accepted", "rejected", "unknown", "skipped", "success", "error"]) {
      expect(isSafeToResumeAnnouncementDelivery(status)).toBe(false);
    }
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
      campaignStatus: "partial",
    });
    expect(
      summarizeAnnouncementDeliveries([{ status: "unknown", attemptCount: 1 }]).campaignStatus,
    ).toBe("unknown");
  });
});
