"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveMobileFeatureFlag } from "@/lib/actions/mobile-feature-flags";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type FlagRow = {
  flag_key: string;
  enabled: boolean;
  rollout_percentage: number;
  platform: "all" | "ios" | "android";
  minimum_app_version: string | null;
  updated_at: string;
};

export function FeatureFlagManager({ flags }: { flags: FlagRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const flag = flags.find((row) => row.flag_key === "value_first_onboarding_v1");

  function submit(formData: FormData) {
    setFeedback(null);
    startTransition(async () => {
      const result = await saveMobileFeatureFlag({
        flagKey: "value_first_onboarding_v1",
        enabled: formData.get("enabled") === "on",
        rolloutPercentage: Number(formData.get("rollout")),
        platform: String(formData.get("platform")) as "all" | "ios" | "android",
        minimumAppVersion: String(formData.get("minimum") ?? ""),
      });
      setFeedback(result.error ?? result.warning ?? "Feature flag saved.");
      if (!result.error) router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader><CardTitle>Value-first onboarding</CardTitle></CardHeader>
      <CardContent>
        <form action={submit} className="grid gap-4 md:grid-cols-2">
          <div className="flex items-center gap-3">
            <input id="enabled" name="enabled" type="checkbox" defaultChecked={flag?.enabled ?? false} />
            <Label htmlFor="enabled">Enabled</Label>
          </div>
          <div className="space-y-2">
            <Label htmlFor="rollout">Rollout percentage</Label>
            <Input id="rollout" name="rollout" type="number" min="0" max="100" step="1" defaultValue={flag?.rollout_percentage ?? 0} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="platform">Platform</Label>
            <select id="platform" name="platform" defaultValue={flag?.platform ?? "all"} className="h-10 rounded-md border bg-background px-3">
              <option value="all">All mobile</option><option value="ios">iOS</option><option value="android">Android</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="minimum">Minimum app version (optional)</Label>
            <Input id="minimum" name="minimum" defaultValue={flag?.minimum_app_version ?? ""} placeholder="1.2.3" />
          </div>
          <div className="md:col-span-2 flex items-center gap-4">
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save flag"}</Button>
            {feedback && <p role="status" className="text-sm text-muted-foreground">{feedback}</p>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
