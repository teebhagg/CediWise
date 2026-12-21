export function createSingleFlightRequest<T>(load: () => Promise<T>): () => Promise<T> {
  let active: Promise<T> | null = null;
  return () => {
    if (active) return active;
    const request = load();
    active = request;
    void request.finally(() => {
      if (active === request) active = null;
    }).catch(() => undefined);
    return request;
  };
}
