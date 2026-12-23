export type InvalidatableRequest<T> = (() => Promise<T>) & { invalidate: () => void };

export function createSingleFlightRequest<T>(load: () => Promise<T>): InvalidatableRequest<T> {
  let epoch = 0;
  let active: { epoch: number; promise: Promise<T> } | null = null;
  const request = (() => {
    const requestEpoch = epoch;
    if (active?.epoch === requestEpoch) return active.promise;
    if (active) return active.promise.catch(() => undefined).then(() => request());
    const promise = load();
    active = { epoch: requestEpoch, promise };
    void promise.finally(() => {
      if (active?.promise === promise) active = null;
    }).catch(() => undefined);
    return promise;
  }) as InvalidatableRequest<T>;
  request.invalidate = () => { epoch += 1; };
  return request;
}
