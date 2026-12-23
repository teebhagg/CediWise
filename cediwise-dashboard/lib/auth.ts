import { createAdminClient } from "@/lib/supabase/admin";

const UNAVAILABLE = "Admin access check is temporarily unavailable. Please try again.";

/**
 * Require an admin_users record. A failed lookup throws, so it never grants
 * access and is not reported as "not an admin".
 * Call this in server components/layout; it is async.
 */
export async function isAdmin(
  userId: string | undefined,
  _email: string | undefined
): Promise<boolean> {
  void _email;
  if (!userId) return false;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle()
    .then((result) => result, (cause: unknown) => ({ data: null, error: cause }));
  if (error) throw new Error(UNAVAILABLE, { cause: error });
  return data?.user_id === userId;
}
