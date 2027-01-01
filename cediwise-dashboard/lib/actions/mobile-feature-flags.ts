"use server";

import { isAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

const ALLOWED_FLAGS = [
  "value_first_onboarding_v1",
  "sme_mts_estimate_v1",
  "survive_the_month_cash_flow_v1",
  "variable_income_v1",
] as const;
type AllowedFlag = typeof ALLOWED_FLAGS[number];
type PlatformTarget = "all" | "ios" | "android";

async function requireAdminUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(user.id, user.email ?? undefined))) throw new Error("Unauthorized");
  return user;
}

export async function listMobileFeatureFlags() {
  await requireAdminUser();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("mobile_feature_flags")
    .select("flag_key,enabled,rollout_percentage,platform,minimum_app_version,updated_at")
    .order("flag_key");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function saveMobileFeatureFlag(input: {
  flagKey: string;
  enabled: boolean;
  rolloutPercentage: number;
  platform: PlatformTarget;
  minimumAppVersion: string;
}) {
  const user = await requireAdminUser();
  if (typeof input.enabled !== "boolean") return { error: "Enabled must be true or false." };
  if (!ALLOWED_FLAGS.includes(input.flagKey as AllowedFlag)) return { error: "This flag is not approved for remote control." };
  if (!Number.isInteger(input.rolloutPercentage) || input.rolloutPercentage < 0 || input.rolloutPercentage > 100) {
    return { error: "Rollout must be a whole number from 0 to 100." };
  }
  if (!["all", "ios", "android"].includes(input.platform)) return { error: "Choose a supported platform." };
  if (typeof input.minimumAppVersion !== "string") return { error: "Minimum app version must be text." };
  const minimum = input.minimumAppVersion.trim() || null;
  if (minimum && !/^(0|[1-9]\d*)(?:\.(0|[1-9]\d*)){0,2}$/.test(minimum)) {
    return { error: "Minimum app version must look like 1.2.3." };
  }

  const admin = createAdminClient();
  const row = {
    flag_key: input.flagKey,
    enabled: input.enabled,
    rollout_percentage: input.rolloutPercentage,
    platform: input.platform,
    minimum_app_version: minimum,
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  };
  const { error } = await admin.from("mobile_feature_flags").upsert(row, { onConflict: "flag_key" });
  if (error) return { error: error.message };
  const { error: auditError } = await admin.from("mobile_feature_flag_history").insert({
    flag_key: input.flagKey,
    enabled: input.enabled,
    rollout_percentage: input.rolloutPercentage,
    platform: input.platform,
    minimum_app_version: minimum,
    actor_user_id: user.id,
  });
  revalidatePath("/feature-flags");
  return auditError
    ? { success: true, warning: `Saved, but audit history failed: ${auditError.message}` }
    : { success: true };
}
