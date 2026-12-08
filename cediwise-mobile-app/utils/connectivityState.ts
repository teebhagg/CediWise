/**
 * Online only when the device has a network AND the backend answers. A device
 * can report a network while the backend is unreachable (captive portal, server
 * down), and screens must show offline then. Null means "not known yet".
 */
export function combineConnectivity(
  deviceOnline: boolean | null,
  backendReachable: boolean | null,
): boolean | null {
  if (deviceOnline === false || backendReachable === false) return false;
  if (deviceOnline === true && backendReachable === true) return true;
  return null;
}
