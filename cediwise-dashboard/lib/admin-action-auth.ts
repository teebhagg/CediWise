import { cache } from "react";
import { isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Require a signed-in administrator at each privileged server-action boundary.
 * cache() reuses the result within one server render only, never across requests.
 */
export const requireAdminActionUser = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(user.id, user.email ?? undefined))) {
    throw new Error("Unauthorized");
  }
  return user;
});
