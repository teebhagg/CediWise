export const SERVER_ISSUED_CHECKOUT_PROTOCOL = "server_reference_v1";

export function supportsServerIssuedCheckout(value: unknown): boolean {
  return value === SERVER_ISSUED_CHECKOUT_PROTOCOL;
}
