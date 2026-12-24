import { cache } from "react";
import { fetchDashboardKpis, fetchUserMetrics } from "@/lib/actions/dashboard";
import { fetchSubscriptionMetrics } from "@/lib/actions/subscriptions";

// Share privileged summary reads across sibling Server Components in one render.
// React clears these entries between requests; each action still authorizes itself.
export const getCachedDashboardKpis = cache(fetchDashboardKpis);
export const getCachedUserMetrics = cache(fetchUserMetrics);
export const getCachedSubscriptionMetrics = cache(fetchSubscriptionMetrics);
