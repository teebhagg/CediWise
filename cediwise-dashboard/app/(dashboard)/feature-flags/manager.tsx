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

const MANAGED_FLAGS = [
  { key: "value_first_onboarding_v1", title: "Value-first onboarding", description: "Controls the shipped post-login onboarding path.", defaultEnabled: false, defaultRollout: 0 },
  { key: "sme_mts_estimate_v1", title: "SME Modified Taxation estimate", description: "Controls visibility of the shipped SME estimate flow.", defaultEnabled: false, defaultRollout: 0 },
  { key: "survive_the_month_cash_flow_v1", title: "Survive the Month cash flow", description: "Controls the shipped cash-flow screens and entry points.", defaultEnabled: true, defaultRollout: 100 },
  { key: "variable_income_v1", title: "Contract and varying pay", description: "Lets people choose contract work and pay that changes during setup. Anyone already using it keeps it.", defaultEnabled: false, defaultRollout: 0 },
] as const;

export function FeatureFlagManager({ flags }: { flags: FlagRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Record<string, string>>({});

  function submit(flagKey: string, formData: FormData) {
    setFeedback((previous) => ({ ...previous, [flagKey]: "" }));
    startTransition(async () => {
      const result = await saveMobileFeatureFlag({
        flagKey,
        enabled: formData.get(`${flagKey}-enabled`) === "on",
        rolloutPercentage: Number(formData.get(`${flagKey}-rollout`)),
        platform: String(formData.get(`${flagKey}-platform`)) as "all" | "ios" | "android",
        minimumAppVersion: String(formData.get(`${flagKey}-minimum`) ?? ""),
      });
      setFeedback((previous) => ({
        ...previous,
        [flagKey]: result.error ?? result.warning ?? "Feature flag saved.",
      }));
      if (!result.error) router.refresh();
    });
  }

  return (
    <div className="grid gap-4">
      {MANAGED_FLAGS.map((definition) => {
        const flag = flags.find((row) => row.flag_key === definition.key);
        return (
          <Card key={definition.key}>
            <CardHeader>
              <CardTitle>{definition.title}</CardTitle>
              <p className="text-sm text-muted-foreground">{definition.description}</p>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  submit(definition.key, new FormData(event.currentTarget));
                }}
                className="grid gap-4 md:grid-cols-2"
              >
                <div className="flex items-center gap-3">
                  <input id={`${definition.key}-enabled`} name={`${definition.key}-enabled`} type="checkbox" defaultChecked={flag?.enabled ?? definition.defaultEnabled} />
                  <Label htmlFor={`${definition.key}-enabled`}>Enabled</Label>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${definition.key}-rollout`}>Rollout percentage</Label>
                  <Input id={`${definition.key}-rollout`} name={`${definition.key}-rollout`} type="number" min="0" max="100" step="1" defaultValue={flag?.rollout_percentage ?? definition.defaultRollout} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${definition.key}-platform`}>Platform</Label>
                  <select id={`${definition.key}-platform`} name={`${definition.key}-platform`} defaultValue={flag?.platform ?? "all"} className="h-10 rounded-md border bg-background px-3">
                    <option value="all">All mobile</option><option value="ios">iOS</option><option value="android">Android</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${definition.key}-minimum`}>Minimum app version (optional)</Label>
                  <Input id={`${definition.key}-minimum`} name={`${definition.key}-minimum`} defaultValue={flag?.minimum_app_version ?? ""} placeholder="1.2.3" />
                </div>
                <div className="md:col-span-2 flex items-center gap-4">
                  <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save flag"}</Button>
                  {feedback[definition.key] && <p role="status" className="text-sm text-muted-foreground">{feedback[definition.key]}</p>}
                </div>
              </form>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
