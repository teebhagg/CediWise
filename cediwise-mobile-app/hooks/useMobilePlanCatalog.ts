import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { supabase } from "@/utils/supabase";
import { log } from "@/utils/logger";
import { parseMobilePlanCatalog, type MobilePlanCatalog } from "@/utils/planCatalog";
import { isLatestCatalogResponse } from "@/utils/planCatalogFreshness";
import { createSingleFlightRequest } from "@/utils/singleFlight";

const PLAN_CATALOG_CACHE_KEY = "cediwise:billing-plan-catalog:v1";

const loadServerPlanCatalog = createSingleFlightRequest(async (): Promise<MobilePlanCatalog | null> => {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.functions.invoke("billing-plan-catalog", { method: "GET" });
    if (error) return null;
    const parsed = parseMobilePlanCatalog(data);
    if (!parsed) {
      log.warn("Ignoring unsupported or malformed server plan catalog");
      return null;
    }
    return parsed;
  } catch (error) {
    log.warn("Could not load server plan catalog", error);
    return null;
  }
});

export type MobilePlanCatalogState = {
  catalog: MobilePlanCatalog | null;
  /** True only after the currently displayed catalog was confirmed by the server. */
  isFresh: boolean;
  isRefreshing: boolean;
  lastRefreshFailed: boolean;
  refresh: () => Promise<boolean>;
  markStale: () => void;
};

export function useMobilePlanCatalog(): MobilePlanCatalogState {
  const [catalog, setCatalog] = useState<MobilePlanCatalog | null>(null);
  const [isFresh, setIsFresh] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshFailed, setLastRefreshFailed] = useState(false);
  const isFreshRef = useRef(false);
  const hasLoadedServerCatalog = useRef(false);
  const mounted = useRef(false);
  const requestGeneration = useRef(0);
  const activeRequest = useRef<Promise<boolean> | null>(null);
  const markStale = useCallback(() => {
    loadServerPlanCatalog.invalidate();
    requestGeneration.current += 1;
    activeRequest.current = null;
    isFreshRef.current = false;
    setIsFresh(false);
    setIsRefreshing(false);
  }, []);

  const refresh = useCallback(async () => {
    if (isFreshRef.current) return true;
    if (activeRequest.current) return activeRequest.current;
    requestGeneration.current += 1;
    isFreshRef.current = false;
    setIsFresh(false);
    setIsRefreshing(false);
    const generation = ++requestGeneration.current;
    setIsRefreshing(true);
    setLastRefreshFailed(false);
    const request = (async (): Promise<boolean> => {
      try {
        const parsed = await loadServerPlanCatalog();
        if (!isLatestCatalogResponse({
          responseGeneration: generation,
          currentGeneration: requestGeneration.current,
          isMounted: mounted.current,
        })) return false;
        if (!parsed) {
          setLastRefreshFailed(true);
          return false;
        }
        hasLoadedServerCatalog.current = true;
        setCatalog(parsed);
        try {
          await AsyncStorage.setItem(PLAN_CATALOG_CACHE_KEY, JSON.stringify(parsed));
        } catch (cacheError) {
          log.warn("Could not cache server plan catalog", cacheError);
        }
        if (!isLatestCatalogResponse({
          responseGeneration: generation,
          currentGeneration: requestGeneration.current,
          isMounted: mounted.current,
        })) return false;
        isFreshRef.current = true;
        setIsFresh(true);
        return true;
      } finally {
        if (generation === requestGeneration.current) {
          activeRequest.current = null;
          if (mounted.current) setIsRefreshing(false);
        }
      }
    })();
    activeRequest.current = request;
    return request;
  }, [markStale]);

  useEffect(() => {
    mounted.current = true;
    void AsyncStorage.getItem(PLAN_CATALOG_CACHE_KEY)
      .then((raw) => {
        if (!mounted.current || !raw || hasLoadedServerCatalog.current) return;
        const parsed = parseMobilePlanCatalog(JSON.parse(raw));
        if (!parsed) return;
        setCatalog(parsed);
      })
      .catch((error) => log.warn("Could not load cached server plan catalog", error));

    void refresh();

    return () => {
      mounted.current = false;
      requestGeneration.current += 1;
      activeRequest.current = null;
    };
  }, [refresh]);

  return { catalog, isFresh, isRefreshing, lastRefreshFailed, refresh, markStale };
}
