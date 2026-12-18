export type ExpoPushMessage = {
  to: string;
  [key: string]: unknown;
};

export type ExpoPushResult = {
  outcome: "sent" | "failed" | "unknown";
  ticketId: string | null;
  acceptedTickets: number;
  errorCode: string | null;
};

/** Send Expo's maximum 100 messages per request and classify ambiguous outcomes safely. */
export async function sendExpoPushNotifications(
  accessToken: string,
  messages: ExpoPushMessage[],
): Promise<ExpoPushResult> {
  let acceptedTickets = 0;
  let ticketId: string | null = null;
  let ambiguous = false;
  let errorCode: string | null = null;

  for (let start = 0; start < messages.length; start += 100) {
    try {
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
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
    return { outcome: "unknown", ticketId: null, acceptedTickets, errorCode: errorCode ?? "expo_ticket_outcome_unknown" };
  }
  if (acceptedTickets > 0) {
    return { outcome: "sent", ticketId, acceptedTickets, errorCode: null };
  }
  return {
    outcome: ambiguous ? "unknown" : "failed",
    ticketId: null,
    acceptedTickets: 0,
    errorCode: errorCode ?? "expo_ticket_error",
  };
}
