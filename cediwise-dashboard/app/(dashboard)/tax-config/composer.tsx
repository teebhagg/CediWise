"use client";

import { formatAccraTime } from "@/lib/emails/labels";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  createTaxConfig,
  updateTaxConfig,
  type PAYEBracket,
  type TaxConfigRow,
} from "@/lib/actions/tax-config";
import { fetchTaxSourcePreview } from "@/lib/actions/tax-source-actions";
import type { ScrapedTaxSourcePreview } from "@/lib/tax-source-types";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

function readEditableBrackets(value: unknown): PAYEBracket[] {
  if (!Array.isArray(value)) return [];
  return value.every((band) =>
    band && typeof band === "object" &&
    (band.band_width === null || typeof band.band_width === "number") &&
    typeof band.rate === "number"
  ) ? value as PAYEBracket[] : [];
}

export function TaxConfigComposer({
  onComplete,
  initialData
}: {
  onComplete?: () => void;
  initialData?: TaxConfigRow;
}) {
  const router = useRouter();
  const [country, setCountry] = useState(initialData?.country ?? "ghana");
  const [currency, setCurrency] = useState(initialData?.currency ?? "GHS");
  const [year, setYear] = useState(initialData?.year ?? new Date().getFullYear() + 1);
  const [bracketPeriod, setBracketPeriod] = useState(initialData?.bracket_period ?? "monthly");
  // Editing a published version always starts as a draft; the server preserves
  // the published row and creates a new version on save.

  // SSNIT / Social Security
  const [employeeSsnitRate, setEmployeeSsnitRate] = useState(initialData?.employee_ssnit_rate ?? 0.055);
  const [nhifTransferRate, setNhifTransferRate] = useState(initialData?.nhif_transfer_rate ?? 0.025);
  const [employerSsnitRate, setEmployerSsnitRate] = useState(initialData?.employer_ssnit_rate ?? 0.13);
  const [employerTier2Rate, setEmployerTier2Rate] = useState(initialData?.employer_tier2_rate ?? 0.05);
  const [ssnitMonthlyCap, setSsnitMonthlyCap] = useState(initialData?.ssnit_monthly_cap ?? 69000);
  const [effectiveFrom, setEffectiveFrom] = useState(initialData?.effective_from ?? "");
  const [ruleVersion, setRuleVersion] = useState(initialData?.rule_version ?? "");
  const [sourceUrl, setSourceUrl] = useState(initialData?.source_url ?? "");
  const [sourceEvidence, setSourceEvidence] = useState(initialData?.source_evidence ?? []);
  const [sourcePreview, setSourcePreview] = useState<ScrapedTaxSourcePreview | null>(null);
  const [fetchingSources, setFetchingSources] = useState(false);
  const [sourceEvidenceCleared, setSourceEvidenceCleared] = useState(false);

  function clearSourceEvidenceAfterEdit() {
    if (sourceEvidence.length > 0) {
      setSourceEvidence([]);
      setSourceEvidenceCleared(true);
    }
  }

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [brackets, setBrackets] = useState<PAYEBracket[]>(() => readEditableBrackets(initialData?.paye_brackets).length > 0
    ? readEditableBrackets(initialData?.paye_brackets)
    : initialData ? [] : [
    { band_width: 588, rate: 0 },
    { band_width: 80, rate: 0.05 },
    { band_width: 100, rate: 0.1 },
    { band_width: 2900, rate: 0.175 },
    { band_width: 16000, rate: 0.25 },
    { band_width: 30332, rate: 0.3 },
    { band_width: null, rate: 0.35 },
  ]);

  const addBracket = () => {
    clearSourceEvidenceAfterEdit();
    const newBrackets = [...brackets];
    if (newBrackets.length === 0) {
      newBrackets.push({ band_width: 1000, rate: 0 }, { band_width: null, rate: 0 });
      setBrackets(newBrackets);
      return;
    }
    newBrackets.splice(newBrackets.length - 1, 0, {
      band_width: 1000,
      rate: 0.25,
    });
    setBrackets(newBrackets);
  };

  const removeBracket = (index: number) => {
    if (brackets.length <= 1) return;
    clearSourceEvidenceAfterEdit();
    setBrackets(brackets.filter((_, i) => i !== index));
  };

  const updateBracket = (index: number, patch: Partial<PAYEBracket>) => {
    clearSourceEvidenceAfterEdit();
    setBrackets(
      brackets.map((b, i) => (i === index ? { ...b, ...patch } : b))
    );
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const payload = {
      country,
      currency,
      year,
      status: "draft" as const,
      bracket_period: bracketPeriod,
      employee_ssnit_rate: employeeSsnitRate,
      nhif_transfer_rate: nhifTransferRate,
      employer_ssnit_rate: employerSsnitRate,
      employer_tier2_rate: employerTier2Rate,
      ssnit_monthly_cap: ssnitMonthlyCap,
      paye_brackets: brackets,
      effective_from: effectiveFrom || null,
      rule_version: ruleVersion || null,
      source_url: sourceUrl || null,
      source_evidence: sourceEvidence,
    };

    const result = initialData
      ? await updateTaxConfig(initialData.id, { ...payload, revision: initialData.revision })
      : await createTaxConfig(payload);

    setLoading(false);

    if (result.error) {
      setError(result.error);
    } else {
      router.refresh();
      if (!initialData) setYear(year + 1);
      alert(initialData ? "Tax configuration updated!" : "Tax configuration created successfully!");
      onComplete?.();
    }
  }

  async function handleFetchSources() {
    setSourcePreview(null);
    setFetchingSources(true);
    setError(null);
    try {
      const result = await fetchTaxSourcePreview();
      if (result.error) {
        setError(result.error);
        return;
      }
      if (!result.data) {
        setError("Official source retrieval failed.");
        return;
      }
      setSourcePreview(result.data);
    } catch {
      setError("Official source retrieval failed.");
    } finally {
      setFetchingSources(false);
    }
  }

  function applySourcePreview() {
    if (!sourcePreview) return;
    setCountry(sourcePreview.country);
    setCurrency(sourcePreview.currency);
    setYear(sourcePreview.year);
    setBracketPeriod(sourcePreview.bracket_period);
    setEmployeeSsnitRate(sourcePreview.employee_ssnit_rate);
    setNhifTransferRate(sourcePreview.nhif_transfer_rate);
    setEmployerSsnitRate(sourcePreview.employer_ssnit_rate);
    setEmployerTier2Rate(sourcePreview.employer_tier2_rate);
    setSsnitMonthlyCap(sourcePreview.ssnit_monthly_cap);
    setBrackets(sourcePreview.paye_brackets);
    setEffectiveFrom(sourcePreview.effective_from);
    setRuleVersion(sourcePreview.rule_version);
    setSourceUrl(sourcePreview.source_url);
    setSourceEvidence(sourcePreview.source_evidence);
    setSourceEvidenceCleared(false);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-10">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {initialData && brackets.length === 0 && (
        <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
          This saved rule has malformed PAYE bands. Add and review every bracket before saving the draft.
        </p>
      )}

      {/* Country, Currency, Year */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Field>
          <FieldLabel>Country</FieldLabel>
          <Input
            value={country}
            onChange={(e) => { clearSourceEvidenceAfterEdit(); setCountry(e.target.value); }}
            required
          />
        </Field>
        <Field>
          <FieldLabel>Currency</FieldLabel>
          <Input
            value={currency}
            onChange={(e) => { clearSourceEvidenceAfterEdit(); setCurrency(e.target.value); }}
            required
          />
        </Field>
        <Field>
          <FieldLabel>Year</FieldLabel>
          <Input
            type="number"
            value={year}
            onChange={(e) => { clearSourceEvidenceAfterEdit(); setYear(parseInt(e.target.value)); }}
            required
          />
        </Field>
      </div>

      {/* SSNIT / Social Security */}
      <div className="space-y-3 border-t pt-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          SSNIT / Social Security
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field>
            <FieldLabel>Employee SSNIT Rate</FieldLabel>
            <Input
              type="number"
              step="0.001"
              value={employeeSsnitRate}
              onChange={(e) => { clearSourceEvidenceAfterEdit(); setEmployeeSsnitRate(parseFloat(e.target.value)); }}
              required
            />
          </Field>
          <Field>
            <FieldLabel>NHIF transfer rate (informational)</FieldLabel>
            <Input
              type="number"
              step="0.001"
              value={nhifTransferRate}
              onChange={(e) => { clearSourceEvidenceAfterEdit(); setNhifTransferRate(parseFloat(e.target.value)); }}
              required
            />
          </Field>
          <Field>
            <FieldLabel>Employer SSNIT Rate</FieldLabel>
            <Input
              type="number"
              step="0.001"
              value={employerSsnitRate}
              onChange={(e) => { clearSourceEvidenceAfterEdit(); setEmployerSsnitRate(parseFloat(e.target.value)); }}
              required
            />
          </Field>
          <Field>
            <FieldLabel>Tier 2 allocation (within total pension contribution)</FieldLabel>
            <Input
              type="number"
              step="0.001"
              value={employerTier2Rate}
              onChange={(e) => { clearSourceEvidenceAfterEdit(); setEmployerTier2Rate(parseFloat(e.target.value)); }}
              required
            />
          </Field>
          <Field>
            <FieldLabel>SSNIT Monthly Cap ({currency})</FieldLabel>
            <Input
              type="number"
              step="1"
              value={ssnitMonthlyCap}
              onChange={(e) => { clearSourceEvidenceAfterEdit(); setSsnitMonthlyCap(parseFloat(e.target.value)); }}
              required
            />
          </Field>
        </div>
      </div>

      {initialData && initialData.status !== "draft" && (
        <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
          This published version is read-only. Saving changes creates a new draft and keeps this version in history.
        </p>
      )}

      <div className="space-y-3 border-t pt-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Rule provenance
        </h3>
        <p className="text-xs text-muted-foreground">
          Fetch current values from fixed GRA and SSNIT sources, review them, and save them as a draft. Fetching never activates a rule.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={fetchingSources || loading} onClick={handleFetchSources}>
            {fetchingSources ? "Fetching official sources…" : "Fetch latest official rules"}
          </Button>
          {sourcePreview && <Button type="button" variant="secondary" onClick={applySourcePreview}>Use preview values</Button>}
        </div>
        {sourcePreview && <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-xs">
          <p className="font-semibold">Preview: {sourcePreview.rule_version}, effective {sourcePreview.effective_from}</p>
          <p>PAYE: {sourcePreview.paye_brackets.map((band) => `${band.band_width === null ? "remainder" : `GHS ${band.band_width.toLocaleString()}`} @ ${(band.rate * 100).toFixed(2)}%`).join(" · ")}</p>
          <p>SSNIT: employee {(sourcePreview.employee_ssnit_rate * 100).toFixed(2)}%, employer {(sourcePreview.employer_ssnit_rate * 100).toFixed(2)}%, NHIF allocation {(sourcePreview.nhif_transfer_rate * 100).toFixed(2)}%, Tier 2 allocation {(sourcePreview.employer_tier2_rate * 100).toFixed(2)}%, cap GHS {sourcePreview.ssnit_monthly_cap.toLocaleString()}, minimum insurable earnings GHS {sourcePreview.ssnit_minimum_insurable_earnings.toLocaleString()}.</p>
          <p>Maximum/minimum contributions: GHS {sourcePreview.ssnit_maximum_contribution.toLocaleString()} / GHS {sourcePreview.ssnit_minimum_contribution.toLocaleString()}.</p>
          <ul className="space-y-2">{sourcePreview.source_evidence.map((item) => <li key={item.source_url} className="break-all">
            {item.source_name}: <a className="underline" href={item.source_url} target="_blank" rel="noreferrer">{item.source_url}</a> · retrieved {formatAccraTime(item.retrieved_at)} · SHA-256 {item.content_sha256.slice(0, 12)}…
            <ul className="ml-4 list-disc">{item.extracted_fields.map((field) => <li key={field}>{field}</li>)}</ul>
          </li>)}</ul>
        </div>}
        {sourceEvidenceCleared && <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
          Imported source evidence was cleared because a source-backed rule value changed. Fetch and apply a fresh preview to save evidence with these values.
        </p>}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field>
            <FieldLabel>Effective from</FieldLabel>
          <Input type="date" value={effectiveFrom} onChange={(e) => { clearSourceEvidenceAfterEdit(); setEffectiveFrom(e.target.value); }} />
          </Field>
          <Field>
            <FieldLabel>Rule version</FieldLabel>
          <Input value={ruleVersion} onChange={(e) => { clearSourceEvidenceAfterEdit(); setRuleVersion(e.target.value); }} placeholder="e.g. ghana-paye-2026-09-01" />
          </Field>
          <Field>
            <FieldLabel>Official source URL</FieldLabel>
          <Input type="url" value={sourceUrl} onChange={(e) => { clearSourceEvidenceAfterEdit(); setSourceUrl(e.target.value); }} placeholder="https://gra.gov.gh/..." />
          </Field>
        </div>
      </div>

      {/* PAYE Brackets */}
      <div className="space-y-4 border-t pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            PAYE Progressive Brackets ({bracketPeriod})
          </h3>
          <div className="flex gap-2">
            <select
              value={bracketPeriod}
              onChange={(e) => { clearSourceEvidenceAfterEdit(); setBracketPeriod(e.target.value); }}
              className="h-8 rounded-md border bg-background px-2 text-xs"
            >
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addBracket}
            >
              <HugeiconsIcon icon={Add01Icon} className="mr-1 size-4" />
              Add tier
            </Button>
          </div>
        </div>

        {brackets.map((bracket, index) => (
          <div
            key={index}
            className="flex items-end gap-3 rounded-lg border bg-muted/30 p-3"
          >
            <Field className="flex-1">
              <FieldLabel>
                Band Width{bracket.band_width === null ? " (∞ remainder)" : ""}
              </FieldLabel>
              <Input
                type={bracket.band_width === null ? "text" : "number"}
                step="0.01"
                disabled={bracket.band_width === null}
                value={
                  bracket.band_width === null ? "∞ (remainder)" : bracket.band_width
                }
                onChange={(e) =>
                  updateBracket(index, {
                    band_width:
                      e.target.value === ""
                        ? null
                        : parseFloat(e.target.value),
                  })
                }
              />
            </Field>
            <Field className="flex-1">
              <FieldLabel>Rate (0 to 1)</FieldLabel>
              <Input
                type="number"
                step="0.005"
                value={bracket.rate}
                onChange={(e) =>
                  updateBracket(index, { rate: parseFloat(e.target.value) })
                }
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive mb-1"
              disabled={brackets.length <= 1}
              onClick={() => removeBracket(index)}
            >
              <HugeiconsIcon icon={Delete02Icon} className="size-4" />
            </Button>
          </div>
        ))}
      </div>

      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Saving..." : initialData ? "Save Draft Version" : "Create Draft"}
      </Button>
    </form>
  );
}
