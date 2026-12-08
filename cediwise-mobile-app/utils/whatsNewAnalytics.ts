import type { WhatsNewEntry } from "@/constants/featureGuides";
import { getPostHogOptional } from "@/utils/analytics/posthogClientRef";

export type WhatsNewEvent = "shown" | "opened" | "snoozed" | "dismissed";

export function trackWhatsNew(
  event: WhatsNewEvent,
  entry: WhatsNewEntry,
  source: "home" | "history" = "home",
) {
  getPostHogOptional()?.capture(`whats_new_${event}`, {
    entry_key: entry.key,
    entry_revision: entry.revision,
    entry_version: entry.version,
    source,
  });
}
