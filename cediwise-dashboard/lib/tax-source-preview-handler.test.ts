import { describe, expect, it, vi } from "vitest";
import { createTaxSourcePreviewHandler } from "../../supabase/functions/tax-source-preview/handler";

function request(method = "POST", headers: Record<string, string> = {}) {
  return new Request("https://local.test/tax-source-preview", { method, headers });
}

describe("tax source preview Edge Function boundary", () => {
  it("rejects non-POST requests before source retrieval", async () => {
    const scrape = vi.fn();
    const handler = createTaxSourcePreviewHandler({ serviceRoleKey: "server-only", scrape });
    const response = await handler(request("GET"));
    expect(response.status).toBe(405);
    expect(scrape).not.toHaveBeenCalled();
  });

  it("requires matching internal bearer and API key credentials", async () => {
    const scrape = vi.fn();
    const handler = createTaxSourcePreviewHandler({ serviceRoleKey: "server-only", scrape });
    const response = await handler(request("POST", {
      authorization: "Bearer server-only",
      apikey: "wrong",
    }));
    expect(response.status).toBe(401);
    expect(scrape).not.toHaveBeenCalled();
  });

  it("runs source retrieval only for the trusted server caller", async () => {
    const preview = { country: "ghana", year: 2026 };
    const scrape = vi.fn().mockResolvedValue(preview);
    const handler = createTaxSourcePreviewHandler({ serviceRoleKey: "server-only", scrape });
    const response = await handler(request("POST", {
      authorization: "Bearer server-only",
      apikey: "server-only",
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(preview);
    expect(scrape).toHaveBeenCalledOnce();
  });

  it("returns a bounded source error without a stack trace", async () => {
    const handler = createTaxSourcePreviewHandler({
      serviceRoleKey: "server-only",
      scrape: vi.fn().mockRejectedValue(new Error("official table changed")),
    });
    const response = await handler(request("POST", {
      authorization: "Bearer server-only",
      apikey: "server-only",
    }));
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ error: "official table changed" });
  });
});
