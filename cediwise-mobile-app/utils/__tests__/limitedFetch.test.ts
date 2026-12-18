/**
 * The local PostgREST pool is small (default 10). Startup fires many parallel
 * requests, and the excess time out with PGRST003. A fetch wrapper must keep
 * in-flight requests under the limit and release a slot even when one fails.
 */
import { createLimitedFetch } from "@/utils/limitedFetch";

describe("createLimitedFetch", () => {
  it("never has more than the limit in flight", async () => {
    let inFlight = 0;
    let peak = 0;
    const base = jest.fn(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return new Response("ok");
    });
    const limited = createLimitedFetch(base as unknown as typeof fetch, 3);
    await Promise.all(Array.from({ length: 12 }, (_, i) => limited(`https://x/${i}`)));
    expect(base).toHaveBeenCalledTimes(12);
    expect(peak).toBe(3);
  });

  it("releases its slot when a request rejects", async () => {
    const base = jest
      .fn<Promise<Response>, [string]>()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue(new Response("ok"));
    const limited = createLimitedFetch(base as unknown as typeof fetch, 1);
    await expect(limited("https://x/a")).rejects.toThrow("network down");
    await expect(limited("https://x/b")).resolves.toBeInstanceOf(Response);
  });
});

import { coalesceIdenticalGets } from "@/utils/limitedFetch";

describe("coalesceIdenticalGets", () => {
  it("sends one request for identical GETs that are in flight together", async () => {
    const base = jest.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return new Response('{"ok":true}', { status: 200 });
    });
    const dedupe = coalesceIdenticalGets(base as unknown as typeof fetch);
    const [a, b, c] = await Promise.all([
      dedupe("https://x/profiles?id=eq.1", { headers: { authorization: "t1" } }),
      dedupe("https://x/profiles?id=eq.1", { headers: { authorization: "t1" } }),
      dedupe("https://x/profiles?id=eq.1", { headers: { authorization: "t1" } }),
    ]);
    expect(base).toHaveBeenCalledTimes(1);
    expect(await a.json()).toEqual({ ok: true });
    expect(await b.json()).toEqual({ ok: true });
    expect(await c.json()).toEqual({ ok: true });
  });

  it("does not share different URLs, different auth, or non-GET requests", async () => {
    const base = jest.fn(async () => new Response("{}", { status: 200 }));
    const dedupe = coalesceIdenticalGets(base as unknown as typeof fetch);
    await Promise.all([
      dedupe("https://x/a", { headers: { authorization: "t1" } }),
      dedupe("https://x/b", { headers: { authorization: "t1" } }),
      dedupe("https://x/a", { headers: { authorization: "t2" } }),
      dedupe("https://x/a", { method: "POST", headers: { authorization: "t1" } }),
    ]);
    expect(base).toHaveBeenCalledTimes(4);
  });
});
