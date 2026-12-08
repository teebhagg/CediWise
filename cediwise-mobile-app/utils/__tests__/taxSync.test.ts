describe("taxSync effective-dated cache", () => {
  beforeEach(async () => {
    jest.resetModules();
  });

  async function loadTaxSync(client?: unknown) {
    const storage = await import("@react-native-async-storage/async-storage");
    await storage.default.clear();
    jest.doMock("../supabase", () => ({ supabase: client ?? null }));
    return import("../taxSync");
  }

  function makeServerRow(overrides: Record<string, unknown> = {}) {
    return {
      employee_ssnit_rate: 0.055,
      ssnit_monthly_cap: 69000,
      nhif_transfer_rate: 0.025,
      paye_brackets: [
        { band_width: 588, rate: 0 }, { band_width: 80, rate: 0.05 },
        { band_width: 100, rate: 0.1 }, { band_width: 2900, rate: 0.175 },
        { band_width: 16000, rate: 0.25 }, { band_width: 30332, rate: 0.3 },
        { band_width: null, rate: 0.35 },
      ],
      year: 2026,
      updated_at: "2026-09-01T00:00:00.000Z",
      effective_from: "2026-09-01",
      rule_version: "ghana-paye-2026-09-01",
      source_url: "https://gra.gov.gh/domestic-tax/tax-types/paye/",
      validated_at: "2026-09-01T00:00:00.000Z",
      bracket_period: "monthly",
      ...overrides,
    };
  }

  function makeSupabaseClient(result: { data: unknown; error: unknown }) {
    const query: Record<string, jest.Mock> = {};
    for (const method of ["select", "eq", "not", "order", "limit"]) {
      query[method] = jest.fn(() => query);
    }
    query.maybeSingle = jest.fn().mockResolvedValue(result);
    return { from: jest.fn(() => query), query };
  }

  it("uses a separate cache namespace for the 1 September 2026 rules", async () => {
    const { TAX_CONFIG_CACHE_KEY } = await loadTaxSync();
    expect(TAX_CONFIG_CACHE_KEY).toBe("cediwise_global_tax_config:2026-09-01");
  });

  it("ignores an old unversioned cached tax schedule", async () => {
    const storage = await import("@react-native-async-storage/async-storage");
    const { GHANA_TAX_FALLBACK_2026, getActiveTaxConfig } = await loadTaxSync();
    await storage.default.setItem(
      "cediwise_global_tax_config",
      JSON.stringify({
        ...GHANA_TAX_FALLBACK_2026,
        paye_brackets: [{ band_width: 490, rate: 0 }, { band_width: null, rate: 0.05 }],
      }),
    );

    await expect(getActiveTaxConfig()).resolves.toEqual(GHANA_TAX_FALLBACK_2026);
  });

  it("rejects malformed cached configuration rather than applying it", async () => {
    const storage = await import("@react-native-async-storage/async-storage");
    const { GHANA_TAX_FALLBACK_2026, TAX_CONFIG_CACHE_KEY, getActiveTaxConfig } = await loadTaxSync();
    await storage.default.setItem(
      TAX_CONFIG_CACHE_KEY,
      JSON.stringify({ ...GHANA_TAX_FALLBACK_2026, paye_brackets: [] }),
    );

    await expect(getActiveTaxConfig()).resolves.toEqual(GHANA_TAX_FALLBACK_2026);
  });

  it("requires positive bounded bands and a final unbounded band", async () => {
    const { GHANA_TAX_FALLBACK_2026, isValidTaxConfig } = await loadTaxSync();
    expect(isValidTaxConfig(GHANA_TAX_FALLBACK_2026)).toBe(true);
    expect(
      isValidTaxConfig({
        ...GHANA_TAX_FALLBACK_2026,
        paye_brackets: [{ band_width: 0, rate: 0 }, { band_width: null, rate: 0.05 }],
      }),
    ).toBe(false);
    expect(
      isValidTaxConfig({
        ...GHANA_TAX_FALLBACK_2026,
        paye_brackets: [{ band_width: 588, rate: 0 }],
      }),
    ).toBe(false);
    expect(
      isValidTaxConfig({
        ...GHANA_TAX_FALLBACK_2026,
        paye_brackets: [{ band_width: 588, rate: 0.2 }, { band_width: null, rate: 0.1 }],
      }),
    ).toBe(false);
  });

  it("keeps the last source-backed server rule usable offline without age expiry", async () => {
    const { GHANA_TAX_FALLBACK_2026, isTaxEstimateUsable } = await loadTaxSync();
    const now = Date.parse("2026-11-28T12:00:00.000Z");
    const cachedRule = {
      config: GHANA_TAX_FALLBACK_2026,
      source: "cache" as const,
      ruleYear: 2026,
      ruleVersion: "ghana-paye-2026-09-01",
      effectiveFrom: "2020-01-01",
      sourceUrl: "https://gra.gov.gh/domestic-tax/tax-types/paye/",
      validatedAt: "2020-01-01T00:00:00.000Z",
      serverUpdatedAt: null,
      fetchedAt: "2020-01-01T00:00:00.000Z",
    };
    expect(isTaxEstimateUsable(cachedRule, now)).toBe(true);
    expect(isTaxEstimateUsable({ ...cachedRule, sourceUrl: "https://www.ssnit.org.gh/" }, now)).toBe(true);
    expect(isTaxEstimateUsable({ ...cachedRule, sourceUrl: "https://gra.gov.gh:443/" }, now)).toBe(false);
    expect(isTaxEstimateUsable({ ...cachedRule, sourceUrl: "https://user@gra.gov.gh/" }, now)).toBe(false);
    expect(isTaxEstimateUsable({ ...cachedRule, source: "bundled" }, now)).toBe(false);
    expect(isTaxEstimateUsable({ ...cachedRule, sourceUrl: null }, now)).toBe(false);
    expect(isTaxEstimateUsable({ ...cachedRule, effectiveFrom: "2026-12-01" }, now)).toBe(false);
    expect(isTaxEstimateUsable({ ...cachedRule, validatedAt: "2026-12-01T00:00:00.000Z" }, now)).toBe(false);
  });

  it("does not let a slow cache read overwrite a newer loaded snapshot", async () => {
    const storage = await import("@react-native-async-storage/async-storage");
    const { GHANA_TAX_FALLBACK_2026, getTaxConfigSnapshot } = await loadTaxSync();
    let finishFirstRead!: (value: string | null) => void;
    jest.spyOn(storage.default, "getItem")
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirstRead = resolve; }))
      .mockResolvedValueOnce(JSON.stringify({
        version: 1,
        config: GHANA_TAX_FALLBACK_2026,
        ruleYear: 2026,
        ruleVersion: "ghana-paye-2026-09-01",
        effectiveFrom: "2026-09-01",
        sourceUrl: "https://gra.gov.gh/domestic-tax/tax-types/paye/",
        validatedAt: "2026-09-01T00:00:00.000Z",
        serverUpdatedAt: "2026-09-01T00:00:00.000Z",
        fetchedAt: "2026-09-01T00:00:00.000Z",
      }));

    const slowRead = getTaxConfigSnapshot();
    const newerRead = getTaxConfigSnapshot();
    await newerRead;
    finishFirstRead(null);

    await expect(slowRead).resolves.toMatchObject({ source: "cache", ruleVersion: "ghana-paye-2026-09-01" });
  });

  it("persists and publishes a verified rule only after a successful server refresh", async () => {
    const db = makeSupabaseClient({ data: makeServerRow(), error: null });
    const { TAX_CONFIG_CACHE_KEY, syncTaxConfig, subscribeTaxConfig } = await loadTaxSync(db);
    const seen: string[] = [];
    subscribeTaxConfig((snapshot) => seen.push(snapshot.source));

    await syncTaxConfig();

    const storage = await import("@react-native-async-storage/async-storage");
    const cached = JSON.parse((await storage.default.getItem(TAX_CONFIG_CACHE_KEY))!);
    expect(cached.ruleVersion).toBe("ghana-paye-2026-09-01");
    expect(seen).toContain("server");
    expect(db.from).toHaveBeenCalledWith("tax_config");
    expect(db.query.select).toHaveBeenCalledWith(expect.not.stringContaining("validated_by"));
  });

  it("retains the last cached rule when the server has no active verified row", async () => {
    const { GHANA_TAX_FALLBACK_2026, TAX_CONFIG_CACHE_KEY, getTaxConfigSnapshot, syncTaxConfig } = await loadTaxSync(
      makeSupabaseClient({ data: null, error: null }),
    );
    const storage = await import("@react-native-async-storage/async-storage");
    await storage.default.setItem(TAX_CONFIG_CACHE_KEY, JSON.stringify({
      version: 1,
      config: GHANA_TAX_FALLBACK_2026,
      ruleYear: 2026,
      ruleVersion: "previous-valid-rule",
      effectiveFrom: "2026-09-01",
      sourceUrl: "https://gra.gov.gh/domestic-tax/tax-types/paye/",
      validatedAt: "2026-09-01T00:00:00.000Z",
      serverUpdatedAt: "2026-09-01T00:00:00.000Z",
      fetchedAt: "2026-09-01T00:00:00.000Z",
    }));
    await getTaxConfigSnapshot();

    await syncTaxConfig();

    await expect(getTaxConfigSnapshot()).resolves.toMatchObject({ source: "cache", ruleVersion: "previous-valid-rule" });
  });

  it("keeps the cached rule and avoids a raw console error when refresh fails", async () => {
    const db = makeSupabaseClient({ data: null, error: new Error("fetch failed: request timed out") });
    const { GHANA_TAX_FALLBACK_2026, TAX_CONFIG_CACHE_KEY, getTaxConfigSnapshot, syncTaxConfig } = await loadTaxSync(db);
    const storage = await import("@react-native-async-storage/async-storage");
    await storage.default.setItem(TAX_CONFIG_CACHE_KEY, JSON.stringify({
      version: 1,
      config: GHANA_TAX_FALLBACK_2026,
      ruleYear: 2026,
      ruleVersion: "previous-valid-rule",
      effectiveFrom: "2026-09-01",
      sourceUrl: "https://gra.gov.gh/domestic-tax/tax-types/paye/",
      validatedAt: "2026-09-01T00:00:00.000Z",
      serverUpdatedAt: "2026-09-01T00:00:00.000Z",
      fetchedAt: "2026-09-01T00:00:00.000Z",
    }));
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await getTaxConfigSnapshot();
      await syncTaxConfig();

      await expect(getTaxConfigSnapshot()).resolves.toMatchObject({ source: "cache", ruleVersion: "previous-valid-rule" });
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("uses the bundled rule without a raw console error when cache loading fails", async () => {
    const { getTaxConfigSnapshot } = await loadTaxSync();
    const storage = await import("@react-native-async-storage/async-storage");
    jest.spyOn(storage.default, "getItem").mockRejectedValue(new Error("disk unavailable"));
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(getTaxConfigSnapshot()).resolves.toMatchObject({ source: "bundled" });
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("does not publish a server rule when durable cache storage fails", async () => {
    const db = makeSupabaseClient({ data: makeServerRow(), error: null });
    const { syncTaxConfig, subscribeTaxConfig } = await loadTaxSync(db);
    const seen: string[] = [];
    subscribeTaxConfig((snapshot) => seen.push(snapshot.source));
    const storage = await import("@react-native-async-storage/async-storage");
    jest.spyOn(storage.default, "setItem").mockRejectedValueOnce(new Error("disk full"));
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});

    await syncTaxConfig();

    expect(seen).not.toContain("server");
    logError.mockRestore();
  });
});
