import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listTbillRates } from "@/lib/actions/tbill-rates";
import { Suspense } from "react";
import { AddTbillRateForm } from "./add-tbill-rate-form";
import { TbillRatesTable } from "./tbill-rates-table";

export default async function TbillRatesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; perPage?: string }>;
}) {
  const { page: pageStr, perPage: perPageStr } = await searchParams;
  const requestedPage = Number.parseInt(pageStr ?? "1", 10) || 1;
  const requestedPerPage = Number.parseInt(perPageStr ?? "20", 10) || 20;
  const page = Math.min(10_000, Math.max(1, requestedPage));
  const perPage = Math.min(100, Math.max(1, requestedPerPage));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">T-Bill Rates</h1>
        <p className="text-muted-foreground">
          Manage Bank of Ghana rates used for educational T-Bill estimates.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Add rate</CardTitle>
          <CardDescription>
            Enter the published interest rate and issue date from a Bank of Ghana source. Rates are treated as stale after 14 days.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AddTbillRateForm />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Recent rates</CardTitle>
          <CardDescription>
            Latest T-Bill rates, most recent first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-muted/50" />}>
            <TbillRatesTableWrapper page={page} perPage={perPage} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

async function TbillRatesTableWrapper({
  page,
  perPage,
}: {
  page: number;
  perPage: number;
}) {
  const { data: rates, total } = await listTbillRates(page, perPage);
  return (
    <TbillRatesTable
      rates={rates}
      total={total}
      page={page}
      perPage={perPage}
    />
  );
}
