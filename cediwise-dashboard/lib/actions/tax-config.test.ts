import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, createClient, isAdmin } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  isAdmin: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { activateTaxConfig, createTaxConfig, deleteTaxConfig, updateTaxConfig } from "./tax-config";

function makeRule(overrides: Record<string, unknown> = {}) {
  return {
    id: "draft-1",
    country: "ghana",
    currency: "GHS",
    year: 2026,
    status: "draft",
    bracket_period: "monthly",
    employee_ssnit_rate: 0.055,
    nhif_transfer_rate: 0.025,
    employer_ssnit_rate: 0.13,
    employer_tier2_rate: 0.025,
    ssnit_monthly_cap: 69000,
    paye_brackets: [
      { band_width: 588, rate: 0 },
      { band_width: 80, rate: 0.05 },
      { band_width: 100, rate: 0.1 },
      { band_width: 2900, rate: 0.175 },
      { band_width: 16000, rate: 0.25 },
      { band_width: 30332, rate: 0.3 },
      { band_width: null, rate: 0.35 },
    ],
    effective_from: "2026-09-01",
    rule_version: "GRA-2026-09",
    source_url: "https://gra.gov.gh/domestic-tax/tax-types/paye/",
    validated_at: null,
    validated_by: null,
    revision: 7,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function setAdmin(isAllowed: boolean) {
  createClient.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "admin-1", email: "admin@example.com" } } }) },
  });
  isAdmin.mockResolvedValue(isAllowed);
}

describe("tax configuration publishing actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAdmin(true);
  });

  it("saves scraped source evidence only with a draft tax configuration", async () => {
    const sourceEvidence = [
      { source_name: "GRA PAYE", source_url: "https://gra.gov.gh/domestic-tax/tax-types/paye/", retrieved_at: "2026-12-06T00:00:00.000Z", content_sha256: "a".repeat(64), effective_from: "2026-09-01", extracted_fields: ["assessment year: 2026"] },
      { source_name: "SSNIT notice PDF", source_url: "https://www.ssnit.org.gh/files/notice.pdf", retrieved_at: "2026-12-06T00:00:00.000Z", content_sha256: "b".repeat(64), effective_from: "2026-01-01", extracted_fields: ["maximum insurable earnings: 69000"] },
    ];
    const query = {
      insert: vi.fn(() => query),
      select: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: makeRule({ source_evidence: sourceEvidence }), error: null }),
    };
    createAdminClient.mockReturnValue({ from: vi.fn(() => query) });

    const result = await createTaxConfig({
      country: "ghana", currency: "GHS", year: 2026, status: "draft", bracket_period: "monthly",
      employee_ssnit_rate: 0.055, nhif_transfer_rate: 0.025, employer_ssnit_rate: 0.13,
      employer_tier2_rate: 0.025, ssnit_monthly_cap: 69000,
      paye_brackets: makeRule().paye_brackets, effective_from: "2026-09-01", rule_version: "GRA-2026-09",
      source_url: "https://gra.gov.gh/domestic-tax/tax-types/paye/", source_evidence: sourceEvidence,
    });

    expect(result).toMatchObject({ data: { status: "draft", source_evidence: sourceEvidence } });
    expect(query.insert).toHaveBeenCalledWith([expect.objectContaining({ status: "draft", source_evidence: sourceEvidence })]);
  });

  it("rejects malformed source evidence before database access", async () => {
    const result = await createTaxConfig({
      country: "ghana", currency: "GHS", year: 2026, status: "draft", bracket_period: "monthly",
      employee_ssnit_rate: 0.055, nhif_transfer_rate: 0.025, employer_ssnit_rate: 0.13,
      employer_tier2_rate: 0.025, ssnit_monthly_cap: 69000,
      paye_brackets: makeRule().paye_brackets, effective_from: "2026-09-01", rule_version: "GRA-2026-09",
      source_url: "https://gra.gov.gh/domestic-tax/tax-types/paye/", source_evidence: [{ source_url: "https://example.com" }],
    } as never);

    expect(result.error).toMatch(/source evidence/);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("uses the atomic publication RPC with the reviewed draft revision and admin identity", async () => {
    const rule = makeRule();
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: rule, error: null }),
    };
    const rpc = vi.fn().mockResolvedValue({ error: null });
    createAdminClient.mockReturnValue({ from: vi.fn(() => query), rpc });

    await expect(activateTaxConfig("draft-1", "ghana", true, 7)).resolves.toEqual({ success: true });

    expect(query.eq).toHaveBeenCalledWith("id", "draft-1");
    expect(rpc).toHaveBeenCalledWith("activate_tax_config_draft", {
      p_tax_config_id: "draft-1",
      p_country: "ghana",
      p_expected_revision: 7,
      p_actor_id: "admin-1",
    });
  });

  it("rejects a draft that changed after the review screen loaded", async () => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: makeRule({ revision: 8 }), error: null }),
    };
    const rpc = vi.fn();
    createAdminClient.mockReturnValue({ from: vi.fn(() => query), rpc });

    await expect(activateTaxConfig("draft-1", "ghana", true, 7)).resolves.toEqual({
      error: "This draft changed after it was loaded. Reload and review it again before publishing.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed brackets before calling the publication RPC", async () => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: makeRule({ paye_brackets: [null] }), error: null }),
    };
    const rpc = vi.fn();
    createAdminClient.mockReturnValue({ from: vi.fn(() => query), rpc });

    const result = await activateTaxConfig("draft-1", "ghana", true, 7);
    expect(result.error).toMatch(/PAYE brackets/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["non-GHS currency", { currency: "USD" }, "GHS"],
    ["annual brackets", { bracket_period: "annual" }, "monthly"],
    ["future effective date", { effective_from: "2099-01-01" }, "effective date"],
    ["unapproved source domain", { source_url: "https://gra.gov.gh.example.com/rates" }, "official"],
    ["source URL port", { source_url: "https://gra.gov.gh:443/rates" }, "official"],
    ["source URL credentials", { source_url: "https://user@gra.gov.gh/rates" }, "official"],
    ["source URL surrounding whitespace", { source_url: " https://gra.gov.gh/rates " }, "official"],
    ["out-of-range SSNIT rate", { employee_ssnit_rate: 1.5 }, "rates"],
    ["decreasing PAYE rates", { paye_brackets: [{ band_width: 100, rate: 0.2 }, { band_width: null, rate: 0.1 }] }, "PAYE brackets"],
  ] as const)("blocks publication for %s", async (_label, overrides, expectedMessage) => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: makeRule(overrides), error: null }),
    };
    const rpc = vi.fn();
    createAdminClient.mockReturnValue({ from: vi.fn(() => query), rpc });

    const result = await activateTaxConfig("draft-1", "ghana", true, 7);
    expect(result.error).toContain(expectedMessage);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("prevents an edit from changing a row after it is no longer a draft", async () => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: makeRule(), error: null }),
      update: vi.fn(() => query),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    createAdminClient.mockReturnValue({ from: vi.fn(() => query) });

    await expect(updateTaxConfig("draft-1", { rule_version: "edit", revision: 7 })).resolves.toEqual({
      error: "This configuration is no longer a draft. Reload the tax configuration list.",
    });
    expect(query.eq).toHaveBeenCalledWith("status", "draft");
    expect(query.eq).toHaveBeenCalledWith("revision", 7);
    expect(query.maybeSingle).toHaveBeenCalled();
  });

  it("prevents deleting a row that ceased to be a draft after the read", async () => {
    const readQuery = {
      select: vi.fn(() => readQuery),
      eq: vi.fn(() => readQuery),
      single: vi.fn().mockResolvedValue({ data: { status: "draft", revision: 7 }, error: null }),
    };
    const deleteQuery = {
      eq: vi.fn(() => deleteQuery),
      select: vi.fn(() => deleteQuery),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    const from = vi.fn(() => ({
      select: readQuery.select,
      eq: readQuery.eq,
      single: readQuery.single,
      delete: vi.fn(() => deleteQuery),
    }));
    createAdminClient.mockReturnValue({ from });

    await expect(deleteTaxConfig("draft-1", 7)).resolves.toEqual({
      error: "This configuration is no longer a draft. Reload the tax configuration list.",
    });
    expect(deleteQuery.eq).toHaveBeenCalledWith("status", "draft");
    expect(deleteQuery.eq).toHaveBeenCalledWith("revision", 7);
  });

  it("rejects a stale draft edit before writing", async () => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({ data: makeRule({ revision: 8 }), error: null }),
      update: vi.fn(() => query),
    };
    createAdminClient.mockReturnValue({ from: vi.fn(() => query) });

    await expect(updateTaxConfig("draft-1", { rule_version: "edit", revision: 7 })).resolves.toEqual({
      error: "This draft changed after you opened it. Reload it before saving.",
    });
    expect(query.update).not.toHaveBeenCalled();
  });

  it("rejects non-admins before creating a service-role client", async () => {
    setAdmin(false);
    await expect(activateTaxConfig("draft-1", "ghana", true, 7)).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
