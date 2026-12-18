import { describe, expect, it } from "vitest";
import { hasTrustedDispatchAuthorization } from "./dispatch-auth";

describe("email campaign dispatch authorization", () => {
  const serviceRoleKey = "server-only-service-role-key";

  it("accepts the exact service-role bearer token", () => {
    expect(
      hasTrustedDispatchAuthorization(`Bearer ${serviceRoleKey}`, serviceRoleKey),
    ).toBe(true);
  });

  it.each([
    [null, "missing authorization"],
    ["", "empty authorization"],
    ["Bearer anon-key", "anonymous key"],
    ["Bearer user-access-token", "user access token"],
    ["Bearer wrong-service-key", "wrong service key"],
    [serviceRoleKey, "missing bearer scheme"],
    [`Bearer ${serviceRoleKey} extra`, "extra authorization value"],
  ])("rejects %s (%s)", (authorization) => {
    expect(hasTrustedDispatchAuthorization(authorization, serviceRoleKey)).toBe(false);
  });

  it("rejects all callers when the server key is unavailable", () => {
    expect(hasTrustedDispatchAuthorization("Bearer any-token", "")).toBe(false);
  });
});
