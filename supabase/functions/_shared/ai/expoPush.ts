export type ExpoPushMessage = {
  to: string;
  [key: string]: unknown;
};

export type ExpoPushResult = {
  outcome: "sent" | "failed" | "unknown";
  ticketId: string | null;
  acceptedTickets: number;
  errorCode: string | null;
  /** Phones Expo says no longer have the app. They should be switched off. */
  goneTokens: string[];
};

/** EXPO_PUSH_URL is for local tests only. Leave it unset on a hosted project. */
const pushUrl = () => Deno.env.get("EXPO_PUSH_URL") || "https://exp.host/--/api/v2/push/send";

/** Send Expo's maximum 100 messages per request and classify ambiguous outcomes safely. */
export async function sendExpoPushNotifications(
  accessToken: string,
  messages: ExpoPushMessage[],
): Promise<ExpoPushResult> {
  let acceptedTickets = 0;
  let ticketId: string | null = null;
  let ambiguous = false;
  let errorCode: string | null = null;
  const goneTokens: string[] = [];

  for (let start = 0; start < messages.length; start += 100) {
    try {
      const response = await fetch(pushUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(messages.slice(start, start + 100)),
        signal: AbortSignal.timeout(10_000),
      });
      const result = await response.json().catch(() => null);
      const tickets = Array.isArray(result?.data) ? result.data : [];
      const batch = messages.slice(start, start + 100);
      const batchSize = batch.length;
      const ticketShapesAreValid = tickets.length === batchSize && tickets.every((ticket: {
        status?: unknown;
        id?: unknown;
        details?: { error?: unknown };
      }) =>
        (ticket?.status === "ok" && typeof ticket.id === "string" && ticket.id.length > 0) ||
        (ticket?.status === "error" && typeof ticket.details?.error === "string" && ticket.details.error.length > 0)
      );
      const accepted = tickets.filter((ticket: { status?: unknown; id?: unknown }) =>
        ticket?.status === "ok" && typeof ticket.id === "string"
      );
      acceptedTickets += accepted.length;
      if (ticketId === null && typeof accepted[0]?.id === "string") ticketId = accepted[0].id;

      // Tickets come back in the order the messages were sent, but only a full batch can be matched up.
      if (tickets.length === batchSize) {
        tickets.forEach((ticket: { details?: { error?: unknown } }, i: number) => {
          if (ticket?.details?.error === "DeviceNotRegistered") goneTokens.push(batch[i].to);
        });
      }

      if (!response.ok || tickets.length === 0 || !ticketShapesAreValid) {
        ambiguous = true;
        errorCode = `expo_http_${response.status}`;
      } else if (accepted.length < batchSize) {
        const firstError = tickets.find((ticket: { status?: unknown; details?: { error?: unknown } }) => ticket?.status === "error");
        if (firstError) {
          errorCode = typeof firstError?.details?.error === "string"
            ? firstError.details.error
            : "expo_ticket_error";
        } else {
          ambiguous = true;
          errorCode = "expo_ticket_outcome_unknown";
        }
      }
    } catch {
      ambiguous = true;
      errorCode = "expo_transport_outcome_unknown";
    }
  }

  if (ambiguous) {
    return { outcome: "unknown", ticketId: null, acceptedTickets, errorCode: errorCode ?? "expo_ticket_outcome_unknown", goneTokens };
  }
  if (acceptedTickets > 0) {
    return { outcome: "sent", ticketId, acceptedTickets, errorCode: null, goneTokens };
  }
  return {
    outcome: ambiguous ? "unknown" : "failed",
    ticketId: null,
    acceptedTickets: 0,
    errorCode: errorCode ?? "expo_ticket_error",
    goneTokens,
  };
}
