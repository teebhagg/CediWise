import { hasInternalServiceToken } from "./internalServiceAuth.ts";

function request(token?: string): Request {
  const headers = new Headers();
  if (token !== undefined) headers.set("x-internal-service-token", token);
  return new Request("https://example.test", { method: "POST", headers });
}

Deno.test("internal service token rejects missing and incorrect tokens", () => {
  if (hasInternalServiceToken(request(), "cron-secret", "service-key")) {
    throw new Error("Expected missing token to be rejected");
  }
  if (hasInternalServiceToken(request("wrong"), "cron-secret", "service-key")) {
    throw new Error("Expected incorrect token to be rejected");
  }
});

Deno.test("dedicated cron secret takes precedence over the service-role fallback", () => {
  if (!hasInternalServiceToken(request("cron-secret"), "cron-secret", "service-key")) {
    throw new Error("Expected configured cron secret to be accepted");
  }
  if (hasInternalServiceToken(request("service-key"), "cron-secret", "service-key")) {
    throw new Error("Expected service-role fallback to be rejected when cron secret is set");
  }
});

Deno.test("service-role key is the fallback only when cron secret is unset", () => {
  if (!hasInternalServiceToken(request("service-key"), "", "service-key")) {
    throw new Error("Expected service-role fallback to be accepted");
  }
  if (hasInternalServiceToken(request("service-key"), "", "")) {
    throw new Error("Expected missing configured credentials to fail closed");
  }
});
