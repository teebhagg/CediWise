import { useEffect, useState } from "react";
import {
  GHANA_TAX_FALLBACK_2026,
  getTaxConfigSnapshot,
  isTaxEstimateUsable,
  subscribeTaxConfig,
  type TaxConfig,
  type TaxConfigSnapshot,
} from "@/utils/taxSync";

function configForSnapshot(snapshot: TaxConfigSnapshot): TaxConfig {
  return isTaxEstimateUsable(snapshot) ? snapshot.config : GHANA_TAX_FALLBACK_2026;
}

/** Shared mobile tax rule for salary-derived budget and learning estimates. */
export function useTaxConfig(): TaxConfig {
  const [config, setConfig] = useState<TaxConfig>(GHANA_TAX_FALLBACK_2026);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeTaxConfig((snapshot) => {
      if (active) setConfig(configForSnapshot(snapshot));
    });
    void getTaxConfigSnapshot().then((snapshot) => {
      if (active) setConfig(configForSnapshot(snapshot));
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return config;
}
