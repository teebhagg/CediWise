import type { ProfileVitals } from "./profileVitals";

export type ProfileHomeState = "loading" | "unavailable" | "setup" | "ready";

export function profileHomeState(input: {
  isLoading: boolean;
  vitals: Pick<ProfileVitals, "setup_completed"> | null;
}): ProfileHomeState {
  if (input.vitals) return input.vitals.setup_completed ? "ready" : "setup";
  return input.isLoading ? "loading" : "unavailable";
}
