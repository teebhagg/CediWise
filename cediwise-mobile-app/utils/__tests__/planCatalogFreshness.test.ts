import { canStartPaidCheckout, isLatestCatalogResponse } from "../planCatalogFreshness";

describe("plan catalog freshness gates", () => {
  it("enables paid checkout only with a fresh catalog and confirmed connectivity", () => {
    expect(canStartPaidCheckout({ hasCatalog: true, isFresh: true, isConnected: true })).toBe(true);
    expect(canStartPaidCheckout({ hasCatalog: true, isFresh: false, isConnected: true })).toBe(false);
    expect(canStartPaidCheckout({ hasCatalog: true, isFresh: true, isConnected: false })).toBe(false);
    expect(canStartPaidCheckout({ hasCatalog: false, isFresh: true, isConnected: true })).toBe(false);
    expect(canStartPaidCheckout({ hasCatalog: true, isFresh: true, isConnected: null })).toBe(false);
  });

  it("rejects stale responses and responses received after unmount", () => {
    expect(isLatestCatalogResponse({ responseGeneration: 4, currentGeneration: 4, isMounted: true })).toBe(true);
    expect(isLatestCatalogResponse({ responseGeneration: 3, currentGeneration: 4, isMounted: true })).toBe(false);
    expect(isLatestCatalogResponse({ responseGeneration: 4, currentGeneration: 4, isMounted: false })).toBe(false);
  });
});
