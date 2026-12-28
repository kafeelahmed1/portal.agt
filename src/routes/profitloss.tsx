import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { ProfitLossChart } from "@/components/app/ProfitLossChart";
import { ProfitLossRecordDialog } from "@/components/app/ProfitLossRecordDialog";
import { ProfitLossRecordsTable } from "@/components/app/ProfitLossRecordsTable";
import { ProfitLossSummaryCards } from "@/components/app/ProfitLossSummaryCards";
import { Section } from "@/components/app/fields";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDeleteProfitLossRecord, useProfitLossRecords } from "@/lib/profit-loss-queries";
import {
  currentMonthKey,
  filterProfitLossByPeriod,
  formatMonth,
  searchProfitLossRecords,
  summarizeProfitLoss,
  type ProfitLossRecord,
} from "@/lib/profit-loss";

type ProfitLossSearch = { month?: string; q?: string };

export const Route = createFileRoute("/profitloss")({
  ssr: false,
  validateSearch: (search): ProfitLossSearch => {
    const result: ProfitLossSearch = {};
    if (
      typeof search["month"] === "string" &&
      (search["month"] === "all" || /^\d{4}-(0[1-9]|1[0-2])$/.test(search["month"]))
    ) {
      result.month = search["month"];
    }
    if (typeof search["q"] === "string") result.q = search["q"];
    return result;
  },
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Profit & Loss Analytics — AIN General Trading LLC" },
      { name: "description", content: "Manage internal invoice-cost records and review monthly or All Time Profit & Loss analytics." },
      { property: "og:title", content: "Profit & Loss Analytics — AIN General Trading LLC" },
      { property: "og:description", content: "Invoice-cost records, automatic 5% cost VAT, profit margins and historical analytics." },
    ],
  }),
  component: ProfitLossPage,
});

function ProfitLossPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/profitloss" });
  const selectedPeriod = search.month ?? currentMonthKey();
  const query = search.q ?? "";
  const { data: records = [], isLoading, isError, error } = useProfitLossRecords();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ProfitLossRecord | null>(null);
  const [deleting, setDeleting] = useState<ProfitLossRecord | null>(null);
  const deleteRecord = useDeleteProfitLossRecord();

  const periodRecords = useMemo(
    () => filterProfitLossByPeriod(records, selectedPeriod),
    [records, selectedPeriod],
  );
  const visibleRecords = useMemo(
    () => searchProfitLossRecords(periodRecords, query),
    [periodRecords, query],
  );
  const summary = useMemo(() => summarizeProfitLoss(periodRecords), [periodRecords]);

  const openNew = () => {
    setEditing(null);
    setEditorOpen(true);
  };
  const openEdit = (record: ProfitLossRecord) => {
    setEditing(record);
    setEditorOpen(true);
  };
  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await deleteRecord.mutateAsync(deleting.id);
      toast.success(`${deleting.invoice_number} removed from Profit & Loss analytics.`);
      setDeleting(null);
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "The record could not be deleted.");
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 px-3 py-6 sm:px-6">
      <PageHeader
        eyebrow="Financial management"
        title="Profit & Loss Analytics"
        description="Standalone internal invoice-cost records. No quotation, delivery note or tax invoice document is created."
        actions={
          <Button variant="brand" onClick={openNew}>
            <Plus className="h-4 w-4" /> Add Invoice Record
          </Button>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-card lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="pl-period" className="mb-1.5 block text-xs font-medium text-muted-foreground">Reporting period</label>
            <select
              id="pl-period"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-sm"
              value={selectedPeriod === "all" ? "all" : "month"}
              onChange={(event) => {
                const month = event.target.value === "all" ? "all" : currentMonthKey();
                void navigate({ search: (previous) => ({ ...previous, month }) });
              }}
            >
              <option value="month">Select Month and Year</option>
              <option value="all">All Time</option>
            </select>
          </div>
          {selectedPeriod !== "all" && (
            <div className="relative">
              <label htmlFor="pl-month" className="mb-1.5 block text-xs font-medium text-muted-foreground">Month and year</label>
              <CalendarDays className="pointer-events-none absolute bottom-2.5 left-3 h-4 w-4 text-muted-foreground" />
              <Input
                id="pl-month"
                type="month"
                value={selectedPeriod}
                onChange={(event) => {
                  if (event.target.value) {
                    void navigate({ search: (previous) => ({ ...previous, month: event.target.value }) });
                  }
                }}
                className="w-44 pl-9"
              />
            </div>
          )}
          {selectedPeriod !== currentMonthKey() && (
            <Button
              variant="outline"
              onClick={() => void navigate({ search: (previous) => ({ ...previous, month: currentMonthKey() }) })}
            >
              Current Month
            </Button>
          )}
        </div>
        <div className="relative w-full lg:max-w-sm">
          <label htmlFor="pl-search" className="mb-1.5 block text-xs font-medium text-muted-foreground">Search records</label>
          <Search className="pointer-events-none absolute bottom-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <Input
            id="pl-search"
            value={query}
            onChange={(event) => void navigate({ search: (previous) => ({ ...previous, q: event.target.value }) })}
            placeholder="Customer, invoice or PO number"
            className="pl-9"
          />
        </div>
      </div>

      {isError ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {error instanceof Error ? error.message : "Profit & Loss records could not be loaded."}
        </div>
      ) : (
        <>
          <ProfitLossSummaryCards summary={summary} detailed />
          <Section
            title={`Financial insights — ${formatMonth(selectedPeriod)}`}
            action={<span className="text-xs text-muted-foreground">{periodRecords.length} record{periodRecords.length === 1 ? "" : "s"}</span>}
          >
            {isLoading ? (
              <div className="flex min-h-72 items-center justify-center text-sm text-muted-foreground">Loading financial analytics…</div>
            ) : (
              <ProfitLossChart summary={summary} records={periodRecords} period={selectedPeriod} />
            )}
          </Section>

          <section className="overflow-hidden rounded-xl border bg-card shadow-card">
            <div className="flex flex-col gap-2 border-b bg-surface/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
                  <span className="bg-brand-gradient h-4 w-1 rounded-full" aria-hidden />
                  Saved Invoice Records
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Showing {visibleRecords.length} of {periodRecords.length} records for {formatMonth(selectedPeriod)}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={openNew}>
                <Plus className="h-4 w-4" /> Add record
              </Button>
            </div>
            {isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Loading saved records…</div>
            ) : (
              <ProfitLossRecordsTable records={visibleRecords} onEdit={openEdit} onDelete={setDeleting} />
            )}
          </section>
        </>
      )}

      <ProfitLossRecordDialog open={editorOpen} onOpenChange={setEditorOpen} record={editing} />

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && !deleteRecord.isPending && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this Profit & Loss record?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.invoice_number} for {deleting?.customer_name} will be removed from all summaries and charts. This does not delete any existing tax invoice document.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRecord.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteRecord.isPending}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleteRecord.isPending ? "Deleting…" : "Delete Record"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
