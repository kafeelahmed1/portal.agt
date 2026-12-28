import { Link } from "@tanstack/react-router";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DOC_LABEL, type DocumentRecord } from "@/lib/types";
import { formatDate, formatMoney } from "@/lib/calc";
import { StatusBadge } from "./StatusBadge";
import { DocumentActions } from "./DocumentActions";

export function DocumentsTable({ docs, empty }: { docs: DocumentRecord[]; empty: React.ReactNode }) {
  if (!docs.length) return <div className="px-4 py-12 text-center text-sm text-muted-foreground">{empty}</div>;
  return (
    <Table>
      <TableHeader>
        <TableRow className="bg-surface hover:bg-surface [&>th]:text-[11px] [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wider">
          <TableHead>Document No.</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Customer</TableHead>
          <TableHead>Date</TableHead>
          <TableHead className="text-right">Total (AED)</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {docs.map((d) => (
          <TableRow key={d.id}>
            <TableCell className="font-mono text-[13px] font-medium">
              <Link to="/documents/$id" params={{ id: d.id }} className="text-primary hover:underline">
                {d.number}
              </Link>
            </TableCell>
            <TableCell className="whitespace-nowrap"><span className="rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">{DOC_LABEL[d.type]}</span></TableCell>
            <TableCell className="max-w-[260px] truncate">{d.customer.company_name || "—"}</TableCell>
            <TableCell className="tabular whitespace-nowrap">{formatDate(d.date)}</TableCell>
            <TableCell className="tabular text-right font-medium">{d.type === "delivery_note" ? "—" : formatMoney(d.totals?.total ?? 0)}</TableCell>
            <TableCell>
              <StatusBadge status={d.status} />
            </TableCell>
            <TableCell>
              <DocumentActions doc={d} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
