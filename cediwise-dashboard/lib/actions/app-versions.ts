"use server";

import { summarizeAppVersions, type AppVersionDevice, type AppVersionUsage } from "@/lib/app-version-usage";
import { isAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export type MobileUpdatePolicy = {
  id: string;
  platform: "ios" | "android";
  version: string;
  minimum_supported_version: string | null;
  requires_update: boolean;
  release_notes: string | null;
  updated_at: string;
};

async function requireAdminUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(user.id, user.email ?? undefined))) {
    throw new Error("Unauthorized");
  }
  return user;
}

function parseVersion(raw: string): number[] | null {
  if (!/^(0|[1-9]\d*)(?:\.(0|[1-9]\d*)){0,2}$/.test(raw)) return null;
  const parts = raw.split(".").map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part))) return null;
  return [...parts, 0, 0].slice(0, 3);
}

function compareVersions(a: string, b: string): number {
  const av = parseVersion(a);
  const bv = parseVersion(b);
  if (!av || !bv) throw new Error("Invalid app version");
  for (let index = 0; index < 3; index += 1) {
    if (av[index] !== bv[index]) return av[index] - bv[index];
  }
  return 0;
}

export async function listMobileUpdatePolicies(): Promise<MobileUpdatePolicy[]> {
  await requireAdminUser();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("app_versions")
    .select("id,platform,version,minimum_supported_version,requires_update,release_notes,updated_at")
    .eq("is_active", true)
    .in("platform", ["ios", "android"])
    .order("platform");
  if (error) throw new Error(error.message);
  return (data ?? []) as MobileUpdatePolicy[];
}

export async function getAppVersionUsage(): Promise<AppVersionUsage> {
  const policies = await listMobileUpdatePolicies();
  const admin = createAdminClient();
  const devices: AppVersionDevice[] = [];
  for (let from = 0; ; from += 1_000) {
    const { data, error } = await admin
      .from("push_devices")
      .select("platform,app_version,last_seen_at")
      .eq("is_active", true)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    devices.push(...(data ?? []));
    if ((data ?? []).length < 1_000) break;
  }
  return summarizeAppVersions(devices, Object.fromEntries(policies.map((policy) => [policy.platform, policy.version])));
}

export async function publishMobileUpdatePolicy(input: {
  platform: "ios" | "android";
  version: string;
  minimumSupportedVersion: string;
  releaseNotes: string;
}) {
  const user = await requireAdminUser();
  const latest = input.version.trim();
  const minimum = input.minimumSupportedVersion.trim() || null;
  const releaseNotes = input.releaseNotes.trim() || null;
  if (!parseVersion(latest)) return { error: "Enter a valid latest version, such as 1.2.3." };
  if (minimum && !parseVersion(minimum)) {
    return { error: "Enter a valid minimum version, such as 1.2.0, or leave it blank." };
  }
  if (minimum && compareVersions(minimum, latest) > 0) {
    return { error: "The minimum supported version cannot be newer than the latest version." };
  }

  const admin = createAdminClient();
  const { data: current, error: readError } = await admin
    .from("app_versions")
    .select("id,version,minimum_supported_version,requires_update,release_notes")
    .eq("platform", input.platform)
    .eq("is_active", true)
    .maybeSingle();
  if (readError) return { error: readError.message };

  const policy = {
    version: latest,
    minimum_supported_version: minimum,
    requires_update: minimum !== null,
    release_notes: releaseNotes,
    is_active: true,
  };
  const write = current
    ? await admin.from("app_versions").update(policy).eq("id", current.id).select("id").single()
    : await admin.from("app_versions").insert({ platform: input.platform, ...policy }).select("id").single();
  if (write.error) return { error: write.error.message };

  const { error: auditError } = await admin.from("app_version_policy_history").insert({
    platform: input.platform,
    version: latest,
    minimum_supported_version: minimum,
    requires_update: minimum !== null,
    release_notes: releaseNotes,
    actor_user_id: user.id,
  });
  revalidatePath("/app-updates");
  return auditError
    ? { success: true, warning: `Policy saved, but the audit entry failed: ${auditError.message}` }
    : { success: true };
}
