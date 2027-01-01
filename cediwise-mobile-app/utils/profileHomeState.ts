import type { ProfileVitals } from "./profileVitals";

export type ProfileHomeState = "loading" | "unavailable" | "setup" | "ready";

export function profileHomeState(input: {
  isLoading: boolean;
  vitals: Pick<ProfileVitals, "setup_completed"> | null;
  /** The server confirmed this account has no profile yet. */
  notCreated?: boolean;
}): ProfileHomeState {
  if (input.vitals) return input.vitals.setup_completed ? "ready" : "setup";
  if (input.isLoading) return "loading";
  return input.notCreated ? "setup" : "unavailable";
}
