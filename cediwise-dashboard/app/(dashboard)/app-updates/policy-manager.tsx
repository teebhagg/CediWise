"use client";

import { formatAccraTime } from "@/lib/emails/labels";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  publishMobileUpdatePolicy,
  type MobileUpdatePolicy,
} from "@/lib/actions/app-versions";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const PLATFORMS = ["ios", "android"] as const;

export function MobileUpdatePolicyManager({ policies }: { policies: MobileUpdatePolicy[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function save(platform: "ios" | "android", formData: FormData) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await publishMobileUpdatePolicy({
        platform,
        version: String(formData.get("version") ?? ""),
        minimumSupportedVersion: String(formData.get("minimum") ?? ""),
        releaseNotes: String(formData.get("releaseNotes") ?? ""),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage(result.warning ?? `${platform} update policy saved.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {PLATFORMS.map((platform) => {
          const current = policies.find((policy) => policy.platform === platform);
          return (
            <Card key={platform}>
              <CardHeader><CardTitle>{platform === "ios" ? "iOS" : "Android"}</CardTitle></CardHeader>
              <CardContent>
                <form action={(formData) => save(platform, formData)} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor={`${platform}-latest`}>Latest version</Label>
                    <Input id={`${platform}-latest`} name="version" required defaultValue={current?.version ?? ""} placeholder="1.2.3" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`${platform}-minimum`}>Minimum supported version</Label>
                    <Input id={`${platform}-minimum`} name="minimum" defaultValue={current?.minimum_supported_version ?? ""} placeholder="Leave blank for no mandatory gate" />
                    <p className="text-xs text-muted-foreground">Builds below this version are blocked after they refresh policy.</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`${platform}-notes`}>Release notes</Label>
                    <textarea id={`${platform}-notes`} name="releaseNotes" defaultValue={current?.release_notes ?? ""} rows={4} className="w-full rounded-md border bg-background px-3 py-2 text-sm" />
                  </div>
                  {current && <p className="text-xs text-muted-foreground">Last changed: {formatAccraTime(current.updated_at)}</p>}
                  <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save policy"}</Button>
                </form>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
