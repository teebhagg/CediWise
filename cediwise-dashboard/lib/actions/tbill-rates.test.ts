import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, createClient, isAdmin, revalidatePath } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  isAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ isAdmin }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { createTbillRate, listTbillRates } from "./tbill-rates";

const validInput = {
  tenor: "91-day",
  rate: 9.5,
  issueDate: "2026-11-23",
  sourceUrl: "https://www.bog.gov.gh/treasury-and-the-markets/treasury-bill-rates",
};

function signedIn(user: { id: string; email: string } | null = { id: "admin-1", email: "admin@example.com" }) {
  createClient.mockResolvedValue({
    auth: { getUser: vi.fn(async () => ({ data: { user } })) },
  });
}

describe("T-Bill rate actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T12:00:00.000Z"));
    signedIn();
    isAdmin.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects unauthenticated and non-admin calls before service-role access", async () => {
    signedIn(null);
    await expect(listTbillRates()).rejects.toThrow("Unauthorized");
    await expect(createTbillRate(validInput)).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();

    signedIn();
    isAdmin.mockResolvedValue(false);
    await expect(listTbillRates()).rejects.toThrow("Unauthorized");
    await expect(createTbillRate(validInput)).rejects.toThrow("Unauthorized");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("rejects invalid rate data before creating an admin client", async () => {
    await expect(createTbillRate({ ...validInput, sourceUrl: "https://example.com" })).resolves.toEqual({
      error: "Source must be a BoG T-Bill rate table or auction result URL.",
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("records normalized source, issue date, and rate basis", async () => {
    const insertedRows: Record<string, unknown>[] = [];
    const insert = vi.fn(async (row: Record<string, unknown>) => {
      insertedRows.push(row);
      return { error: null };
    });
    const from = vi.fn(() => ({ insert }));
    createAdminClient.mockReturnValue({ from });

    await expect(createTbillRate(validInput)).resolves.toEqual({});

    expect(from).toHaveBeenCalledWith("live_tbill_rates");
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      tenor: "91-day",
      rate: 9.5,
      source_name: "Bank of Ghana",
      source_url: validInput.sourceUrl,
      source_snapshot_id: null,
      issue_date: validInput.issueDate,
      rate_basis: "interest_rate",
    }));
    expect(insertedRows[0]).not.toHaveProperty("recorded_by");
    expect(revalidatePath).toHaveBeenCalledWith("/learning-data/tbill-rates");
  });

  it("lists rates only after authorization and enforces bounded pagination", async () => {
    const range = vi.fn(async () => ({ data: [], error: null, count: 0 }));
    const order = vi.fn(() => ({ range }));
    const select = vi.fn(() => ({ order }));
    createAdminClient.mockReturnValue({ from: vi.fn(() => ({ select })) });

    await expect(listTbillRates(1, 20)).resolves.toEqual({ data: [], total: 0 });
    expect(range).toHaveBeenCalledWith(0, 19);
    await expect(listTbillRates(0, 20)).rejects.toThrow("Invalid pagination.");
    await expect(listTbillRates(1, 101)).rejects.toThrow("Invalid pagination.");
    await expect(listTbillRates(10_001, 20)).rejects.toThrow("Invalid pagination.");
  });
});
