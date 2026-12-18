/**
 * Startup order for the root layout. The launch overlay has to paint before the
 * app tree mounts: mounting the tree first blocks the JS thread, so the overlay
 * never gets its turn and the native splash stays up until the app is ready.
 */
export type LaunchGate = "waiting" | "overlayPainted";

export type LaunchGateEvent = "overlayVisible";

export function advanceLaunchGate(gate: LaunchGate, event: LaunchGateEvent): LaunchGate {
  if (event === "overlayVisible") return "overlayPainted";
  return gate;
}

export function isAppTreeMounted(gate: LaunchGate): boolean {
  return gate === "overlayPainted";
}
