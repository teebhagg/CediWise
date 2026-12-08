/**
 * The Supabase client does not persist sessions here, so a launch while the server
 * is unreachable leaves it signed out in memory until the app restores it again.
 */
export async function restoreMissingSession(
  auth: { getSession: () => Promise<{ data: { session: unknown } }> },
  restore: () => Promise<unknown>,
): Promise<void> {
  const { data } = await auth.getSession();
  if (!data.session) await restore();
}
