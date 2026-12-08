import { useEffect, useState } from "react";
import { BUNDLED_PLAN_PRICES, parsePublishedPlanPrices } from "@/lib/planCatalog";

export function usePlanPrices() {
  const [prices, setPrices] = useState(BUNDLED_PLAN_PRICES);

  useEffect(() => {
    const supabaseUrl = import.meta.env.VITE_PUBLIC_SUPABASE_URL?.trim();
    const publicKey = (
      import.meta.env.VITE_PUBLIC_SUPABASE_KEY ??
      import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY
    )?.trim();
    if (!supabaseUrl || !publicKey) return;

    const controller = new AbortController();
    const endpoint = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/billing-plan-catalog`;
    void fetch(endpoint, {
      method: "GET",
      headers: {
        apikey: publicKey,
        Authorization: `Bearer ${publicKey}`,
      },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return parsePublishedPlanPrices(await response.json());
      })
      .then((published) => {
        if (published && !controller.signal.aborted) setPrices(published);
      })
      .catch(() => {
        // The page remains useful when Supabase or the public catalog is unavailable.
      });

    return () => controller.abort();
  }, []);

  return prices;
}
