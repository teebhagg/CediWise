import { createReconnectRetryGate } from "../reconnectRetry";

describe("history retry on reconnect", () => {
  it("does not loop when the device is online but the server keeps failing", () => {
    const shouldRetry = createReconnectRetryGate();
    expect(shouldRetry(true, true)).toBe(false);
    expect(shouldRetry(true, false)).toBe(false);
    expect(shouldRetry(true, true)).toBe(false);
  });

  it("retries once after the network actually comes back", () => {
    const shouldRetry = createReconnectRetryGate();
    expect(shouldRetry(false, true)).toBe(false);
    expect(shouldRetry(true, true)).toBe(true);
    expect(shouldRetry(true, true)).toBe(false);
  });
});
