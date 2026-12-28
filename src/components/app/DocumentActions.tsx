import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Copy, Download, Eye, MoreHorizontal, Pencil, Printer, Receipt, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { useState } from "react";
import { DOC_LABEL, DOC_SLUG, type DocumentRecord } from "@/lib/types";
import { useDeleteDocument, useSettings } from "@/lib/queries";
import { downloadDocumentPdf, printDocumentPdf } from "@/lib/pdf";
import { EmailComposeDialog } from "./EmailComposeDialog";

export function DocumentActions({ doc, compact = true }: { doc: DocumentRecord; compact?: boolean }) {
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const del = useDeleteDocument();
  const [confirm, setConfirm] = useState(false);
  const [printing, setPrinting] = useState(false);
  const pdfSettings = doc.pdf_settings ?? settings;

  const download = async () => {
    if (!pdfSettings) return;
    try {
      await downloadDocumentPdf(doc, pdfSettings);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-0.5">
      <EmailComposeDialog doc={doc} settings={pdfSettings} compact />
      {compact && (
        <>
          <Button asChild variant="ghost" size="icon" className="h-8 w-8" title="View">
            <Link to="/documents/$id" params={{ id: doc.id }} aria-label={`View ${doc.number}`}>
              <Eye className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="icon" className="h-8 w-8" title="Edit">
            <Link to="/edit/$id" params={{ id: doc.id }} aria-label={`Edit ${doc.number}`}>
              <Pencil className="h-4 w-4" />
            </Link>
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Download PDF" aria-label={`Download ${doc.number}`} onClick={download}>
            <Download className="h-4 w-4" />
          </Button>
        </>
      )}
      <Button variant="ghost" size="icon" className="h-8 w-8" title="Print" aria-label={`Print ${doc.number}`} disabled={printing || !pdfSettings} onClick={async () => {
        if (!pdfSettings) return;
        setPrinting(true);
        try { await printDocumentPdf(doc, pdfSettings); } catch (e) { toast.error(e instanceof Error ? e.message : "Print failed"); } finally { setPrinting(false); }
      }}><Printer className="h-4 w-4" /></Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="More actions">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => navigate({ to: "/create/$type", params: { type: DOC_SLUG[doc.type] }, search: { from: doc.id } })}>
            <Copy className="h-4 w-4" /> Duplicate
          </DropdownMenuItem>
          {doc.type === "quotation" && (
            <>
              <DropdownMenuItem onSelect={() => navigate({ to: "/create/$type", params: { type: "delivery-note" }, search: { from: doc.id } })}>
                <Truck className="h-4 w-4" /> Create Delivery Note
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate({ to: "/create/$type", params: { type: "tax-invoice" }, search: { from: doc.id } })}>
                <Receipt className="h-4 w-4" /> Create Tax Invoice
              </DropdownMenuItem>
            </>
          )}
          {doc.type === "delivery_note" && (
            <DropdownMenuItem onSelect={() => navigate({ to: "/create/$type", params: { type: "tax-invoice" }, search: { from: doc.id } })}>
              <Receipt className="h-4 w-4" /> Create Tax Invoice
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setConfirm(true)}>
            <Trash2 className="h-4 w-4" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure you want to delete this document?</AlertDialogTitle>
            <AlertDialogDescription>{doc.cloud_saved ? `${doc.number} will leave the active history. Its serial number remains permanently reserved.` : `Delete ${doc.number}? Local invoices and delivery notes must first be copied to Cloud to preserve their serial numbers.`}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={del.isPending}
              onClick={async () => {
                try { await del.mutateAsync(doc.id); toast.success(`${DOC_LABEL[doc.type]} ${doc.number} deleted.`); }
                catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete the document."); }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
