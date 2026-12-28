import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  calculateRecord,
  formatMoney,
  formatPercent,
  type ProfitLossRecord,
} from "@/lib/profit-loss";
import { cn } from "@/lib/utils";

export function ProfitLossRecordsTable({
  records,
  onEdit,
  onDelete,
}: {
  records: ProfitLossRecord[];
  onEdit: (record: ProfitLossRecord) => void;
  onDelete: (record: ProfitLossRecord) => void;
}) {
  if (records.length === 0) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm font-medium text-foreground">No invoice-cost records found</p>
        <p className="mt-1 text-sm text-muted-foreground">Add a record or change the selected period and search.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1120px] border-collapse text-sm">
        <thead>
          <tr className="border-b bg-surface/70 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
            <th className="px-4 py-3 font-medium">Customer Name</th>
            <th className="px-3 py-3 font-medium">Invoice Number</th>
            <th className="px-3 py-3 font-medium">PO Number</th>
            <th className="px-3 py-3 text-right font-medium">Invoice Amount</th>
            <th className="px-3 py-3 text-right font-medium">Subtotal</th>
            <th className="px-3 py-3 text-right font-medium">VAT</th>
            <th className="px-3 py-3 text-right font-medium">Total Cost</th>
            <th className="px-3 py-3 text-right font-medium">Profit / Loss</th>
            <th className="px-3 py-3 text-right font-medium">Margin %</th>
            <th className="px-4 py-3 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {records.map((record) => {
            const calculation = calculateRecord(record);
            return (
              <tr key={record.id} className="bg-card transition-colors hover:bg-accent/40">
                <td className="max-w-48 px-4 py-3">
                  <p className="truncate font-medium text-foreground" title={record.customer_name}>{record.customer_name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{record.invoice_date}</p>
                </td>
                <td className="px-3 py-3 font-medium text-primary">{record.invoice_number}</td>
                <td className="px-3 py-3 text-muted-foreground">{record.po_number || "—"}</td>
                <td className="tabular px-3 py-3 text-right">{formatMoney(record.invoice_amount)}</td>
                <td className="tabular px-3 py-3 text-right">{formatMoney(calculation.subtotal)}</td>
                <td className="tabular px-3 py-3 text-right">{formatMoney(calculation.vat)}</td>
                <td className="tabular px-3 py-3 text-right">{formatMoney(calculation.totalCost)}</td>
                <td className={cn("tabular px-3 py-3 text-right font-semibold", calculation.profit < 0 ? "text-destructive" : "text-success")}>
                  {formatMoney(calculation.profit)}
                </td>
                <td className={cn("tabular px-3 py-3 text-right", calculation.margin < 0 ? "text-destructive" : "text-foreground")}>
                  {formatPercent(calculation.margin)}
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <Button type="button" variant="ghost" size="icon" aria-label={`Edit ${record.invoice_number}`} onClick={() => onEdit(record)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${record.invoice_number}`} onClick={() => onDelete(record)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
