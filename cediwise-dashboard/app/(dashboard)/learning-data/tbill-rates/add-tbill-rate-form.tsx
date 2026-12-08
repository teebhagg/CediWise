"use client";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createTbillRate } from "@/lib/actions/tbill-rates";
import { TBILL_RATE_TENORS } from "@/lib/tbillRateValidation";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AddTbillRateForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tenor, setTenor] = useState("91-day");
  const [rate, setRate] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    if (!rate.trim()) {
      setError("Rate is required");
      setLoading(false);
      return;
    }
    try {
      const result = await createTbillRate({
        tenor,
        rate: Number(rate),
        issueDate,
        sourceUrl: sourceUrl.trim(),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setRate("");
      setIssueDate("");
      setSourceUrl("");
      router.refresh();
    } catch {
      setError("Could not add the T-Bill rate. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-4">
      {error && (
        <p className="w-full text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Field>
        <FieldLabel htmlFor="tenor">Tenor</FieldLabel>
        <select
          id="tenor"
          value={tenor}
          onChange={(e) => setTenor(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          disabled={loading}
        >
          {TBILL_RATE_TENORS.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </select>
      </Field>
      <Field>
        <FieldLabel htmlFor="rate">Rate (%)</FieldLabel>
        <Input
          id="rate"
          type="number"
          min={0}
          max={100}
          step="any"
          placeholder="9.5"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="issue-date">BoG issue date</FieldLabel>
        <Input
          id="issue-date"
          type="date"
          value={issueDate}
          onChange={(e) => setIssueDate(e.target.value)}
          disabled={loading}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="source-url">BoG source URL</FieldLabel>
        <Input
          id="source-url"
          type="url"
          placeholder="https://www.bog.gov.gh/..."
          value={sourceUrl}
          onChange={(e) => setSourceUrl(e.target.value)}
          disabled={loading}
        />
      </Field>
      <Button type="submit" disabled={loading}>
        {loading ? "Adding…" : "Add rate"}
      </Button>
    </form>
  );
}
