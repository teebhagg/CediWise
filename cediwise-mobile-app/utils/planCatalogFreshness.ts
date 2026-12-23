export function canStartPaidCheckout(input: {
  hasCatalog: boolean;
  isFresh: boolean;
  isConnected: boolean | null;
}): boolean {
  return input.hasCatalog && input.isFresh && input.isConnected === true;
}

export function isLatestCatalogResponse(input: {
  responseGeneration: number;
  currentGeneration: number;
  isMounted: boolean;
}): boolean {
  return input.isMounted && input.responseGeneration === input.currentGeneration;
}
