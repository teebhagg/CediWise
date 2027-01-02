declare module "expo-notifications" {
  export type EventSubscription = { remove: () => void };
  export type NotificationResponse = {
    actionIdentifier: string;
    notification: {
      date: number;
      request: {
        identifier: string;
        content: {
          data?: Record<string, unknown>;
        };
      };
    };
  };
  export type Notification = {
    request: {
      content: {
        data?: Record<string, unknown>;
        title?: string;
        body?: string;
      };
    };
  };

  export const AndroidImportance: {
    DEFAULT: number;
    HIGH: number;
  };

  export const AndroidNotificationVisibility: {
    PRIVATE: number;
    PUBLIC: number;
  };

  export function setNotificationHandler(handler: {
    handleNotification: () => Promise<{
      shouldShowAlert: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
      shouldShowBanner?: boolean;
      shouldShowList?: boolean;
    }>;
  }): void;

  export function setNotificationChannelAsync(
    channelId: string,
    channel: {
      name: string;
      importance?: number;
      sound?: string | null;
      vibrationPattern?: number[];
      lockscreenVisibility?: number;
    }
  ): Promise<void>;

  export function getPermissionsAsync(): Promise<{
    granted: boolean;
    status?: "granted" | "denied" | "undetermined";
    canAskAgain?: boolean;
  }>;
  export function requestPermissionsAsync(): Promise<{
    granted: boolean;
    status?: "granted" | "denied" | "undetermined";
    canAskAgain?: boolean;
  }>;
  export function getExpoPushTokenAsync(options: { projectId: string }): Promise<{ data: string }>;

  export function scheduleNotificationAsync(input: {
    content: {
      title: string;
      body: string;
      data?: Record<string, unknown>;
      channelId?: string;
    };
    trigger:
      | null
      | { type: "date"; date: Date; channelId?: string }
      | {
          hour: number;
          minute: number;
          repeats?: boolean;
          channelId?: string;
        }
      | {
          type: "date";
          date: Date;
          channelId?: string;
        }
      | {
          type: "daily";
          hour: number;
          minute: number;
          channelId?: string;
        }
      | {
          type: "weekly";
          weekday: number;
          hour: number;
          minute: number;
          channelId?: string;
        };
  }): Promise<string>;

  export function cancelScheduledNotificationAsync(identifier: string): Promise<void>;
  export function getAllScheduledNotificationsAsync(): Promise<{
      identifier: string;
      content: {
        data?: Record<string, unknown>;
      };
    }[]>;
  export function getNextTriggerDateAsync(trigger: {
    type: "weekly";
    weekday: number;
    hour: number;
    minute: number;
    channelId?: string;
  }): Promise<number | null>;
  export function addNotificationResponseReceivedListener(
    listener: (response: NotificationResponse) => void
  ): EventSubscription;
  export function addNotificationReceivedListener(listener: (notification: Notification) => void): EventSubscription;
  export function getLastNotificationResponseAsync(): Promise<NotificationResponse | null>;
  export function clearLastNotificationResponse(): void;
}
