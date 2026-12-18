export type NotificationPermissionState =
  | "allowed"
  | "not_requested"
  | "denied"
  | "unavailable";

export function toNotificationPermissionState(permission: {
  granted: boolean;
  status?: string;
  canAskAgain?: boolean;
}): NotificationPermissionState {
  if (permission.granted || permission.status === "granted") return "allowed";
  if (permission.status === "undetermined" && permission.canAskAgain !== false) {
    return "not_requested";
  }
  if (permission.status === "denied" || permission.canAskAgain === false) {
    return "denied";
  }
  return "unavailable";
}

export function getNotificationPermissionCopy(
  state: NotificationPermissionState,
): string {
  switch (state) {
    case "allowed":
      return "System permission: Allowed.";
    case "not_requested":
      return "System permission: Not requested yet.";
    case "denied":
      return "System permission: Off. Enable CediWise alerts in device Settings.";
    case "unavailable":
      return "System permission status is unavailable.";
  }
}
