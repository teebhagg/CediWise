export type HomeTourEndReason = "completed" | "skipped";

/** Route taken after the Home tour; first-setup users continue into Budget. */
export function getHomeTourEndDestination(
  reason: HomeTourEndReason,
  awaitingPostVitalsBudgetTour: boolean,
): "/(tabs)/(budget)" | "/(tabs)/(budget)?fromVitals=1" | null {
  if (awaitingPostVitalsBudgetTour) {
    return "/(tabs)/(budget)?fromVitals=1";
  }
  return reason === "completed" ? "/(tabs)/(budget)" : null;
}
