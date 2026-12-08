import { createTaxSourcePreviewHandler } from "./handler.ts";
import { scrapeAuthorizedTaxSources } from "./scraper.ts";

Deno.serve(createTaxSourcePreviewHandler({
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  scrape: scrapeAuthorizedTaxSources,
}));
