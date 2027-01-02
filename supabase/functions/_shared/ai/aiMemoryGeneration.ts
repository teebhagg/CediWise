import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Goes up each time the person clears or removes AI memory. Read it before reading memory and send
 * it with the save, which is refused if something was forgotten in between.
 */
export async function readAIMemoryGeneration(admin: SupabaseClient, userId: string): Promise<number> {
  const { data, error } = await admin.from("ai_memory_generations")
    .select("generation").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return Number(data?.generation ?? 0);
}
