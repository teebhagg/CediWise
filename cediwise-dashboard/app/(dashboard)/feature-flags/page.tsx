import { listMobileFeatureFlags } from "@/lib/actions/mobile-feature-flags";
import { FeatureFlagManager } from "./manager";

export default async function FeatureFlagsPage() {
  const flags = await listMobileFeatureFlags();
  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Mobile Feature Flags</h1>
        <p className="text-muted-foreground">Control rollout of code paths already present in supported app builds.</p>
      </div>
      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
        Flags control visibility only. The MoMo background-import hard build gate cannot be overridden here, and paid access must still be enforced by the server.
      </div>
      <FeatureFlagManager flags={flags} />
    </main>
  );
}
