"use client";

import { formatAccraTime } from "@/lib/emails/labels";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type TaxConfigRow } from "@/lib/actions/tax-config";
import { useTaxStore } from "./store";
import { Button } from "@/components/ui/button";
import { PencilEdit01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export function TaxConfigViewer({ config }: { config: TaxConfigRow }) {
  const { openEdit } = useTaxStore();

  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-3xl font-bold">{config.year}</span>
          <Badge className={config.status === 'active' ? 'bg-success/12 text-success' : ''}>
            {config.status.toUpperCase()}
          </Badge>
        </div>
        <Button variant="outline" size="sm" onClick={() => openEdit(config)} className="gap-2">
          <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" />
          Edit configuration
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Country</p>
          <p className="capitalize">{config.country}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Currency</p>
          <p>{config.currency}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Bracket Period</p>
          <p className="capitalize">{config.bracket_period}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Effective from</p>
          <p>{config.effective_from ?? "Not recorded"}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Rule version</p>
          <p>{config.rule_version ?? "Not recorded"}</p>
        </div>
        <div className="space-y-1 col-span-2">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Official source</p>
          {config.source_url ? <a className="break-all text-primary underline" href={config.source_url} target="_blank" rel="noreferrer">{config.source_url}</a> : <p>Not recorded</p>}
        </div>
        {Array.isArray(config.source_evidence) && config.source_evidence.length > 0 && <div className="space-y-2 col-span-2">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Source evidence</p>
          <ul className="space-y-2">{config.source_evidence.map((item, index) => <li key={`${item.source_url}-${index}`} className="break-all text-sm">
            <span className="font-medium">{item.source_name}</span> · effective {item.effective_from} · retrieved {formatAccraTime(item.retrieved_at)}<br />
            <a className="text-primary underline" href={item.source_url} target="_blank" rel="noreferrer">{item.source_url}</a><br />
            <span className="font-mono text-xs text-muted-foreground">SHA-256 {item.content_sha256}</span>
            <ul className="ml-4 list-disc">{item.extracted_fields.map((field) => <li key={field} className="text-xs">{field}</li>)}</ul>
          </li>)}</ul>
        </div>}
        <div className="space-y-1">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Validated at</p>
          <p>{config.validated_at ? formatAccraTime(config.validated_at) : "Not validated"}</p>
        </div>
        <div className="space-y-1">
          <p className="text-xs uppercase text-muted-foreground font-semibold">Verified by (admin ID)</p>
          <p className="break-all">{config.validated_by ?? "Not recorded"}</p>
        </div>
      </div>

      <Card className="bg-muted/30 border-none shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            SSNIT Rates
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-y-4">
          <div>
            <p className="text-xs text-muted-foreground">Employee</p>
            <p className="text-lg font-semibold">{(config.employee_ssnit_rate * 100).toFixed(2)}%</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">NHIF transfer (informational)</p>
            <p className="text-lg font-semibold">{((config.nhif_transfer_rate ?? 0) * 100).toFixed(2)}%</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Employer</p>
            <p className="text-lg font-semibold">{(config.employer_ssnit_rate * 100).toFixed(2)}%</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Tier 2 allocation (within total pension contribution)</p>
            <p className="text-lg font-semibold">{(config.employer_tier2_rate * 100).toFixed(2)}%</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Monthly Cap</p>
            <p className="text-lg font-semibold">{config.currency} {config.ssnit_monthly_cap.toLocaleString()}</p>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          PAYE Progressive Brackets
        </h3>
        {Array.isArray(config.paye_brackets) && config.paye_brackets.length > 0 && config.paye_brackets.every((band) =>
          band && typeof band === "object" &&
          (band.band_width === null || typeof band.band_width === "number") &&
          typeof band.rate === "number"
        ) ? <div className="space-y-2">
          {config.paye_brackets.map((bracket, i) => (
            <div key={i} className="flex items-center justify-between border-b border-border/50 py-2 last:border-0">
              <div className="flex flex-col">
                <span className="text-xs text-muted-foreground">Tier {i + 1}</span>
                <span className="font-medium">
                  {bracket.band_width === null 
                    ? `Over thresholds` 
                    : `Next ${config.currency} ${bracket.band_width.toLocaleString()}`}
                </span>
              </div>
              <Badge variant="secondary" className="text-sm">
                {(bracket.rate * 100).toFixed(1)}%
              </Badge>
            </div>
          ))}
        </div> : <p className="text-sm text-destructive">PAYE bracket data is malformed. Edit the rule into a new draft to repair it.</p>}
      </div>
    </div>
  );
}
