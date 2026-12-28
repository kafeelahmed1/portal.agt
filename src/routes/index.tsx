import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, CalendarDays } from "lucide-react";
import { useMemo } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { ProfitLossChart } from "@/components/app/ProfitLossChart";
import { ProfitLossSummaryCards } from "@/components/app/ProfitLossSummaryCards";
import { Section } from "@/components/app/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProfitLossRecords } from "@/lib/profit-loss-queries";
import {
  currentMonthKey,
  filterProfitLossByPeriod,
  formatMonth,
  summarizeProfitLoss,
} from "@/lib/profit-loss";

type DashboardSearch = { month?: string };

export const Route = createFileRoute("/")({
  ssr: false,
  validateSearch: (search): DashboardSearch => {
    const month = search["month"];
    return typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? { month } : {};
  },
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Profit & Margin Analytics — AIN General Trading LLC" },
      { name: "description", content: "Monthly invoice, cost, profit and margin overview for AIN General Trading LLC." },
      { property: "og:title", content: "Profit & Margin Analytics — AIN General Trading LLC" },
      { property: "og:description", content: "Current monthly Profit & Loss overview with invoice, cost and margin analytics." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const selectedMonth = search.month ?? currentMonthKey();
  const { data: records = [], isLoading, isError, error } = useProfitLossRecords();
  const summary = useMemo(
    () => summarizeProfitLoss(filterProfitLossByPeriod(records, selectedMonth)),
    [records, selectedMonth],
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-3 py-6 sm:px-6">
      <PageHeader
        eyebrow="Financial overview"
        title="Profit & Margin Analytics"
        description={`Monthly overview for ${formatMonth(selectedMonth)}. Values are calculated from your standalone Profit & Loss records.`}
        actions={
          <>
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="month"
                aria-label="Dashboard month and year"
                value={selectedMonth}
                onChange={(event) => {
                  if (event.target.value) void navigate({ search: { month: event.target.value } });
                }}
                className="w-44 pl-9"
              />
            </div>
            <Button asChild variant="brand">
              <Link to="/profitloss" search={{ month: selectedMonth }}>
                View Full Details <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </>
        }
      />

      {isError ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {error instanceof Error ? error.message : "Profit & Loss records could not be loaded."}
        </div>
      ) : (
        <>
          <ProfitLossSummaryCards summary={summary} />
          <Section
            title={`Financial insights — ${formatMonth(selectedMonth)}`}
            action={<span className="text-xs text-muted-foreground">Amounts in AED</span>}
          >
            {isLoading ? (
              <div className="flex min-h-72 items-center justify-center text-sm text-muted-foreground">Loading financial overview…</div>
            ) : (
              <ProfitLossChart summary={summary} records={filterProfitLossByPeriod(records, selectedMonth)} period={selectedMonth} />
            )}
          </Section>
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border bg-card p-4 shadow-card sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-primary">Need the complete invoice-cost register?</p>
              <p className="mt-0.5 text-sm text-muted-foreground">Add, search, edit and delete records, or review All Time analytics.</p>
            </div>
            <Button asChild variant="outline">
              <Link to="/profitloss" search={{ month: selectedMonth }}>
                View Full Details <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
