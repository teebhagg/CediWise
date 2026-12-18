import { supportsServerIssuedCheckout } from "./checkoutProtocol.ts";

Deno.test("only clients using the server-issued reference protocol can quote payment", () => {
  if (!supportsServerIssuedCheckout("server_reference_v1")) throw new Error("current checkout protocol rejected");
  if (supportsServerIssuedCheckout(undefined)) throw new Error("legacy request without a protocol must be rejected");
  if (supportsServerIssuedCheckout("legacy_client_reference")) throw new Error("legacy reference protocol must be rejected");
});
