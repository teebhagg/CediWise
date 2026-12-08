import { useEffect, useState } from "react";

import { supabase } from "@/utils/supabase";
import { log } from "@/utils/logger";
import { parseMobilePlanCatalog, type MobilePlanCatalog } from "@/utils/planCatalog";

export function useMobilePlanCatalog(): MobilePlanCatalog | null {
  const [catalog, setCatalog] = useState<MobilePlanCatalog | null>(null);

  useEffect(() => {
    let active = true;
    if (!supabase) return;

    void supabase.functions.invoke("billing-plan-catalog", { method: "GET" })
      .then(({ data, error }) => {
        if (!active || error) return;
        const parsed = parseMobilePlanCatalog(data);
        if (!parsed) {
          log.warn("Ignoring unsupported or malformed server plan catalog");
          return;
        }
        setCatalog(parsed);
      })
      .catch((error) => log.warn("Could not load server plan catalog", error));

    return () => { active = false; };
  }, []);

  return catalog;
}
