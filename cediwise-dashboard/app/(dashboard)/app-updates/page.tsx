import { getAppVersionUsage, listMobileUpdatePolicies } from "@/lib/actions/app-versions";
import { MobileUpdatePolicyManager } from "./policy-manager";
import { VersionUsage } from "./version-usage";

export default async function AppUpdatesPage() {
  const [policies, usage] = await Promise.all([listMobileUpdatePolicies(), getAppVersionUsage()]);
  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">App Updates</h1>
        <p className="text-muted-foreground">
          Set the latest release and the oldest mobile version allowed to continue.
        </p>
      </div>
      <VersionUsage usage={usage} />
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
        Publish the matching build to its app store before setting a minimum version. Older app builds that do not read the separate minimum may still enforce the legacy latest-version gate.
      </div>
      <MobileUpdatePolicyManager policies={policies} />
    </main>
  );
}
