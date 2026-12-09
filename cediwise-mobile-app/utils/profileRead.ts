import { supabase } from "./supabase";
import { createProfileBatcher } from "./profileBatch";

const batchedRead = createProfileBatcher(async (userId, fields) => {
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await supabase
    .from("profiles")
    .select(fields.join(","))
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as Record<string, unknown> | null;
});

/**
 * Reads the given profile columns, sharing one query with other reads made in
 * the same short window. Same { data, error } shape as the supabase client.
 */
export async function readProfileFields(
  userId: string,
  fields: string[],
): Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }> {
  try {
    return { data: await batchedRead(userId, fields), error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error);
    return { data: null, error: { message } };
  }
}
