/** Accept only the exact server-side service-role bearer used by the dashboard action. */
export function hasTrustedDispatchAuthorization(
  authorization: string | null,
  serviceRoleKey: string,
): boolean {
  if (!authorization || !serviceRoleKey) return false;

  const match = /^Bearer ([^\s]+)$/.exec(authorization);
  if (!match) return false;

  const supplied = new TextEncoder().encode(match[1]);
  const expected = new TextEncoder().encode(serviceRoleKey);
  let difference = supplied.length ^ expected.length;
  const length = Math.max(supplied.length, expected.length);

  for (let index = 0; index < length; index += 1) {
    difference |= (supplied[index] ?? 0) ^ (expected[index] ?? 0);
  }

  return difference === 0;
}
