/** Check a scheduled/internal request against the dedicated cron secret or server-key fallback. */
export function hasInternalServiceToken(
  req: Request,
  cronSecret: string,
  serviceRoleKey: string,
): boolean {
  const token = (req.headers.get("x-internal-service-token") ?? "").trim();
  const expected = (cronSecret || serviceRoleKey).trim();
  return token !== "" && expected !== "" && token === expected;
}
