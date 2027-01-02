import { sendExpoPushNotifications } from "./expoPush.ts";

Deno.test("Expo partial ticket batches remain unresolved", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: [{ status: "error", details: { error: "DeviceNotRegistered" } }],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const result = await sendExpoPushNotifications("synthetic", [
      { to: "ExponentPushToken[synthetic-1]" },
      { to: "ExponentPushToken[synthetic-2]" },
    ]);
    if (result.outcome !== "unknown" || result.errorCode === null) {
      throw new Error("A short ticket batch must stay unresolved");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Expo mixed explicit and malformed tickets remain unresolved", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: [
      { status: "error", details: { error: "DeviceNotRegistered" } },
      { status: "error", details: {} },
    ],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const result = await sendExpoPushNotifications("synthetic", [
      { to: "ExponentPushToken[synthetic-1]" },
      { to: "ExponentPushToken[synthetic-2]" },
    ]);
    if (result.outcome !== "unknown") throw new Error("Malformed ticket prevents a definite failure classification");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("phones without the app are named, and only those", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: [
      { status: "ok", id: "ticket-synthetic-1" },
      { status: "error", details: { error: "DeviceNotRegistered" } },
      { status: "error", details: { error: "MessageRateExceeded" } },
    ],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const result = await sendExpoPushNotifications("synthetic", [{ to: "here" }, { to: "gone" }, { to: "busy" }]);
    if (result.outcome !== "sent" || result.goneTokens.join() !== "gone") throw new Error(`Unexpected ${JSON.stringify(result)}`);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("Expo fully accepted ticket batches are recorded as sent", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: [
      { status: "ok", id: "ticket-synthetic-1" },
      { status: "ok", id: "ticket-synthetic-2" },
    ],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const result = await sendExpoPushNotifications("synthetic", [
      { to: "ExponentPushToken[synthetic-1]" },
      { to: "ExponentPushToken[synthetic-2]" },
    ]);
    if (result.outcome !== "sent" || result.acceptedTickets !== 2) {
      throw new Error("Accepted tickets should be recorded as sent");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
