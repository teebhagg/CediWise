/**
 * Allows one automatic retry per real offline → online change. "Online with a
 * failing server" must not retry by itself, or the saved history is reset in a loop.
 */
export function createReconnectRetryGate() {
  let wasOffline = false;
  return (isConnected: boolean, showingSavedData: boolean): boolean => {
    if (!isConnected) {
      wasOffline = true;
      return false;
    }
    if (!wasOffline || !showingSavedData) return false;
    wasOffline = false;
    return true;
  };
}
