import type { ScrapedTaxSourcePreview } from "../_shared/tax-source-types.ts";

type HandlerDependencies = {
  serviceRoleKey: string;
  scrape: () => Promise<ScrapedTaxSourcePreview>;
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export function createTaxSourcePreviewHandler({ serviceRoleKey, scrape }: HandlerDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    if (!serviceRoleKey) return json({ error: "Tax source preview is not configured." }, 500);

    const authorization = request.headers.get("authorization") ?? "";
    const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
    if (bearer !== serviceRoleKey || request.headers.get("apikey") !== serviceRoleKey) {
      return json({ error: "Unauthorized." }, 401);
    }

    try {
      return json(await scrape(), 200);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Official source retrieval failed.";
      return json({ error: message.slice(0, 240) }, 502);
    }
  };
}
