import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "./fields";
import {
  calculateProfitLoss,
  formatMoney,
  formatPercent,
  todayDateKey,
  type ProfitLossRecord,
  type ProfitLossRecordInput,
} from "@/lib/profit-loss";
import { useCreateProfitLossRecord, useUpdateProfitLossRecord } from "@/lib/profit-loss-queries";

interface FormState {
  customer_name: string;
  invoice_number: string;
  po_number: string;
  invoice_date: string;
  invoice_amount: string;
  costs: string[];
}

function blankForm(): FormState {
  return {
    customer_name: "",
    invoice_number: "",
    po_number: "",
    invoice_date: todayDateKey(),
    invoice_amount: "",
    costs: ["", "", ""],
  };
}

function recordForm(record: ProfitLossRecord): FormState {
  return {
    customer_name: record.customer_name,
    invoice_number: record.invoice_number,
    po_number: record.po_number,
    invoice_date: record.invoice_date,
    invoice_amount: String(record.invoice_amount),
    costs: record.costs.map(String),
  };
}

function previewNumber(value: string): number {
  if (!value.trim()) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function ProfitLossRecordDialog({
  open,
  onOpenChange,
  record,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record: ProfitLossRecord | null;
}) {
  const [form, setForm] = useState<FormState>(blankForm);
  const [error, setError] = useState("");
  const createRecord = useCreateProfitLossRecord();
  const updateRecord = useUpdateProfitLossRecord();
  const saving = createRecord.isPending || updateRecord.isPending;

  useEffect(() => {
    if (open) {
      setForm(record ? recordForm(record) : blankForm());
      setError("");
    }
  }, [open, record]);

  const calculation = useMemo(
    () => calculateProfitLoss(previewNumber(form.invoice_amount), form.costs.map(previewNumber)),
    [form.invoice_amount, form.costs],
  );

  const setField = (field: keyof Omit<FormState, "costs">, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const setCost = (index: number, value: string) => {
    setForm((current) => ({
      ...current,
      costs: current.costs.map((cost, costIndex) => (costIndex === index ? value : cost)),
    }));
  };

  const validateAndBuild = (): ProfitLossRecordInput | null => {
    if (!form.customer_name.trim()) {
      setError("Enter the customer name.");
      return null;
    }
    if (!form.invoice_number.trim()) {
      setError("Enter the invoice number.");
      return null;
    }
    if (!form.invoice_date) {
      setError("Enter a valid invoice date.");
      return null;
    }
    const numericValues = [form.invoice_amount, ...form.costs].map((value) => (value.trim() ? Number(value) : 0));
    if (numericValues.some((value) => !Number.isFinite(value) || value < 0)) {
      setError("Invoice amount and every cost must be a valid number of zero or greater.");
      return null;
    }
    const invoiceAmount = numericValues[0];
    if (invoiceAmount === undefined) return null;
    return {
      customer_name: form.customer_name.trim(),
      invoice_number: form.invoice_number.trim(),
      po_number: form.po_number.trim(),
      invoice_date: form.invoice_date,
      invoice_amount: invoiceAmount,
      costs: numericValues.slice(1),
    };
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const input = validateAndBuild();
    if (!input) return;
    try {
      if (record) {
        await updateRecord.mutateAsync({ id: record.id, input });
        toast.success("Profit & Loss record updated.");
      } else {
        await createRecord.mutateAsync(input);
        toast.success("Profit & Loss record added.");
      }
      onOpenChange(false);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "The record could not be saved.";
      setError(message);
      toast.error(message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{record ? "Edit Profit & Loss Record" : "Add Profit & Loss Record"}</DialogTitle>
          <DialogDescription>
            Internal financial tracking only. This does not create or change a tax invoice document.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer Name" htmlFor="pl-customer">
              <Input
                id="pl-customer"
                value={form.customer_name}
                onChange={(event) => setField("customer_name", event.target.value)}
                placeholder="Customer or company name"
                autoFocus
              />
            </Field>
            <Field label="Invoice Number" htmlFor="pl-invoice-number">
              <Input
                id="pl-invoice-number"
                value={form.invoice_number}
                onChange={(event) => setField("invoice_number", event.target.value)}
                placeholder="e.g. AIN-INV-001"
              />
            </Field>
            <Field label="Purchase Order (PO) Number" htmlFor="pl-po-number">
              <Input
                id="pl-po-number"
                value={form.po_number}
                onChange={(event) => setField("po_number", event.target.value)}
                placeholder="Optional PO reference"
              />
            </Field>
            <Field label="Invoice Date" htmlFor="pl-invoice-date" hint="Today is selected automatically for new records.">
              <Input
                id="pl-invoice-date"
                type="date"
                value={form.invoice_date}
                onChange={(event) => setField("invoice_date", event.target.value)}
              />
            </Field>
            <Field label="Invoice Amount (AED)" htmlFor="pl-invoice-amount" className="sm:col-span-2">
              <Input
                id="pl-invoice-amount"
                inputMode="decimal"
                className="tabular"
                value={form.invoice_amount}
                onChange={(event) => setField("invoice_amount", event.target.value)}
                placeholder="0.00"
              />
            </Field>
          </div>

          <div className="space-y-3 rounded-lg border bg-surface/50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-primary">Cost Items</h3>
                <p className="text-xs text-muted-foreground">Blank fields count as zero. Add as many additional costs as needed.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setForm((current) => ({ ...current, costs: [...current.costs, ""] }))}
              >
                <Plus className="h-4 w-4" /> Add cost
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {form.costs.map((cost, index) => (
                <Field key={index} label={index < 3 ? `Cost ${index + 1} (AED)` : `Additional Cost ${index - 2} (AED)`}>
                  <div className="flex gap-2">
                    <Input
                      aria-label={index < 3 ? `Cost ${index + 1}` : `Additional Cost ${index - 2}`}
                      inputMode="decimal"
                      className="tabular"
                      value={cost}
                      onChange={(event) => setCost(index, event.target.value)}
                      placeholder="0.00"
                    />
                    {index >= 3 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove Additional Cost ${index - 2}`}
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            costs: current.costs.filter((_, costIndex) => costIndex !== index),
                          }))
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </Field>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 sm:grid-cols-5">
            {[
              ["Subtotal", formatMoney(calculation.subtotal)],
              ["VAT 5%", formatMoney(calculation.vat)],
              ["Total Cost", formatMoney(calculation.totalCost)],
              ["Profit / Loss", formatMoney(calculation.profit)],
              ["Margin", formatPercent(calculation.margin)],
            ].map(([label, value]) => (
              <div key={label}>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                <p className={`tabular mt-1 text-sm font-semibold ${label === "Profit / Loss" && calculation.profit < 0 ? "text-destructive" : "text-foreground"}`}>
                  {value}
                </p>
              </div>
            ))}
          </div>

          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" disabled={saving}>
              {saving ? "Saving…" : record ? "Save Changes" : "Add Record"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
