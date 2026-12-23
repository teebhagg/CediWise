import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { maybeSingle, createAdminClient } = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  createAdminClient: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import { isAdmin } from "./auth";

describe("isAdmin", () => {
  const originalEmails = process.env.ADMIN_EMAILS;
  const originalIds = process.env.ADMIN_USER_IDS;

  beforeEach(() => {
    process.env.ADMIN_EMAILS = "";
    process.env.ADMIN_USER_IDS = "";
    vi.clearAllMocks();
    maybeSingle.mockResolvedValue({ data: null, error: null });
    createAdminClient.mockReturnValue({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) });
  });

  afterEach(() => {
    if (originalEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = originalEmails;
    if (originalIds === undefined) delete process.env.ADMIN_USER_IDS;
    else process.env.ADMIN_USER_IDS = originalIds;
  });

  it("returns false when userId and email are undefined", async () => {
    expect(await isAdmin(undefined, undefined)).toBe(false);
  });

  it("returns false when membership and env vars are empty", async () => {
    expect(await isAdmin("user-123", "admin@test.com")).toBe(false);
  });

  it("denies when only email matches ADMIN_EMAILS", async () => {
    process.env.ADMIN_EMAILS = "admin@test.com,other@test.com";
    expect(await isAdmin("user-123", "admin@test.com")).toBe(false);
  });

  it("denies when only a case-insensitive email allowlist matches", async () => {
    process.env.ADMIN_EMAILS = "Admin@Test.com";
    expect(await isAdmin("user-123", "admin@test.com")).toBe(false);
  });

  it("returns false when email does not match ADMIN_EMAILS", async () => {
    process.env.ADMIN_EMAILS = "other@test.com";
    expect(await isAdmin("user-123", "admin@test.com")).toBe(false);
  });

  it("denies when only userId matches ADMIN_USER_IDS", async () => {
    process.env.ADMIN_USER_IDS = "user-123,user-456";
    expect(await isAdmin("user-123", "any@test.com")).toBe(false);
  });

  it("returns false when userId does not match ADMIN_USER_IDS", async () => {
    process.env.ADMIN_USER_IDS = "user-456";
    expect(await isAdmin("user-123", "any@test.com")).toBe(false);
  });

  it("does not grant access for whitespace-padded allowlists", async () => {
    process.env.ADMIN_EMAILS = "  admin@test.com , other@test.com  ";
    expect(await isAdmin("user-123", "admin@test.com")).toBe(false);
  });

  it("allows a verified database member", async () => {
    maybeSingle.mockResolvedValue({ data: { user_id: "user-123" }, error: null });
    expect(await isAdmin("user-123", "admin@test.com")).toBe(true);
  });

  it("denies a mismatched record and denies again after revocation", async () => {
    maybeSingle.mockResolvedValueOnce({ data: { user_id: "other-user" }, error: null });
    maybeSingle.mockResolvedValueOnce({ data: { user_id: "user-123" }, error: null });
    maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    process.env.ADMIN_USER_IDS = "user-123";
    expect(await isAdmin("user-123", "admin@test.com")).toBe(false);
    expect(await isAdmin("user-123", "admin@test.com")).toBe(true);
    expect(await isAdmin("user-123", "admin@test.com")).toBe(false);
  });

  it("fails closed as unavailable when the database reports an error", async () => {
    process.env.ADMIN_EMAILS = "admin@test.com";
    maybeSingle.mockResolvedValue({ data: null, error: new Error("unavailable") });
    await expect(isAdmin("user-123", "admin@test.com")).rejects.toThrow("temporarily unavailable");
  });

  it("fails closed as unavailable when the database throws", async () => {
    process.env.ADMIN_EMAILS = "admin@test.com";
    maybeSingle.mockRejectedValue(new Error("unavailable"));
    await expect(isAdmin("user-123", "admin@test.com")).rejects.toThrow("temporarily unavailable");
  });
});
