/**
 * Do not expose navigation until a mandatory cached decision is known or the
 * bounded remote policy check has settled (success, failure, or timeout).
 */
export function canReleaseUpdateStartup({
  hasCachedMandatoryDecision,
  hasCachedDecision = false,
  policyCheckSettled,
}: {
  hasCachedMandatoryDecision: boolean;
  /** A previously confirmed decision on this device, mandatory or not. */
  hasCachedDecision?: boolean;
  policyCheckSettled: boolean;
}): boolean {
  return hasCachedMandatoryDecision || hasCachedDecision || policyCheckSettled;
}

/** Mount auth routing early, but keep it covered until update policy is safe to release. */
export function getUpdateStartupPresentation(policyDecisionReady: boolean): {
  mountNavigation: true;
  blockNavigation: boolean;
} {
  return { mountNavigation: true, blockNavigation: !policyDecisionReady };
}

export function shouldApplyCachedUpdatePolicy(input: {
  active: boolean;
  hasCachedPolicy: boolean;
  policyConfirmed: boolean;
}): boolean {
  return input.active && input.hasCachedPolicy && !input.policyConfirmed;
}

export function shouldApplyLateUpdatePolicy(input: {
  didTimeOut: boolean;
  requestGeneration: number;
  latestAppliedGeneration: number;
  isMounted: boolean;
}): boolean {
  return input.didTimeOut &&
    input.requestGeneration > input.latestAppliedGeneration &&
    input.isMounted;
}

/** Start optional platform update UI without extending the mandatory-policy startup gate. */
export function startOptionalUpdateCheck(
  check: () => Promise<unknown>,
  onError?: (error: unknown) => void,
): void {
  void Promise.resolve()
    .then(check)
    .catch((error: unknown) => onError?.(error));
}
