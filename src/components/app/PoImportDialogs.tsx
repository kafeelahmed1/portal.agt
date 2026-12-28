import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertCircle, ChevronDown, ChevronUp, FileImage, FileText, History, Loader2, RefreshCw, ScanText, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { loadPdfJs } from "./PdfPreview";
import { extractPurchaseOrder, PO_MAX_BYTES, PO_MIME_TYPES } from "@/lib/po-extract.functions";
import { applyPoToDocument } from "@/lib/po-map";
import { hashFile, poRepository, PoStorageError, type PoRecord } from "@/lib/po-store";
import { DOC_LABEL, type DocumentRecord, type Settings } from "@/lib/types";
import { formatMoney } from "@/lib/calc";
import { cn } from "@/lib/utils";

type Mime = (typeof PO_MIME_TYPES)[number];
const EXT_MIME: Record<string, Mime> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

/** Returns the accepted type of a file, or an error message. */
export function checkPoFile(f: { name: string; type: string; size: number }): { ok: true; mime: Mime } | { ok: false; error: string } {
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = (PO_MIME_TYPES as readonly string[]).includes(f.type) ? (f.type as Mime) : EXT_MIME[ext];
  if (!mime) return { ok: false, error: "Please choose a JPG, JPEG, PNG, WEBP or PDF file." };
  if (f.size === 0) return { ok: false, error: "This file is empty." };
  if (f.size > PO_MAX_BYTES) return { ok: false, error: `This file is ${(f.size / 1048576).toFixed(1)} MB. The limit is ${PO_MAX_BYTES / 1048576} MB.` };
  return { ok: true, mime };
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

/** Fills the open form from a saved PO — no AI call. Returns true when the form was filled. */
function useApplyPo(doc: DocumentRecord, onImport: (next: DocumentRecord) => void) {
  return (rec: PoRecord, successText: string) => {
    const res = applyPoToDocument(rec.data, rec.id, doc);
    if (!res.ok) {
      toast.error(`Could not fill the ${DOC_LABEL[doc.type]}`, { description: res.errors.join(" ") });
      return false;
    }
    onImport(res.doc);
    toast.success(successText, res.warnings.length ? { description: res.warnings.join(" "), duration: 12000 } : undefined);
    return true;
  };
}

interface Picked {
  file: File;
  mime: Mime;
  url: string | null;
  pages: number | null;
}

export function PoImageImportDialog({ doc, settings, onImport }: { doc: DocumentRecord; settings: Settings; onImport: (next: DocumentRecord) => void }) {
  const extract = useServerFn(extractPurchaseOrder);
  const applyPo = useApplyPo(doc, onImport);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [existing, setExisting] = useState<PoRecord | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const running = useRef(false);

  // Free the image preview when it is replaced or the dialog closes.
  useEffect(() => () => void (picked?.url && URL.revokeObjectURL(picked.url)), [picked]);

  // First-page thumbnail and page count for PDFs.
  useEffect(() => {
    if (!picked || picked.mime !== "application/pdf") return;
    let cancelled = false;
    (async () => {
      try {
        const lib = await loadPdfJs();
        const pdf = await lib.getDocument({ data: new Uint8Array(await picked.file.arrayBuffer()) }).promise;
        if (cancelled) return;
        setPicked((p) => (p && p.file === picked.file ? { ...p, pages: pdf.numPages } : p));
        const page = await pdf.getPage(1);
        const vp = page.getViewport({ scale: 260 / page.getViewport({ scale: 1 }).width });
        const c = canvasRef.current;
        if (!c || cancelled) return;
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
      } catch {
        if (!cancelled) setError("This PDF could not be opened. It may be damaged or password-protected.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [picked?.file]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(file: File | undefined) {
    if (!file) return;
    const check = checkPoFile(file);
    setExisting(null);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setPicked({ file, mime: check.mime, url: check.mime === "application/pdf" ? null : URL.createObjectURL(file), pages: null });
  }

  function clear() {
    setPicked(null);
    setError(null);
    setExisting(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function run(force: boolean) {
    if (!picked || running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const buf = await picked.file.arrayBuffer();
      const hash = await hashFile(buf);
      if (!force) {
        const saved = await poRepository.findByHash(hash).catch(() => null);
        if (saved) {
          setExisting(saved);
          return;
        }
      }
      const res = await extract({ data: { fileName: picked.file.name, mimeType: picked.mime, dataBase64: toBase64(buf), supplierName: settings.supplier_name } });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const source = { file_name: picked.file.name, file_type: picked.mime, file_size: picked.file.size, file_hash: hash };
      let rec: PoRecord;
      try {
        rec = await poRepository.create({ model: res.model, source, data: res.data });
      } catch (e) {
        // Still fill the form so the paid extraction is not lost, but say clearly it was not saved.
        rec = { id: "", created_at: new Date().toISOString(), model: res.model, source, data: res.data };
        toast.error("PO not saved to history", { description: e instanceof PoStorageError ? e.message : "This browser would not save the PO.", duration: 15000 });
      }
      if (applyPo(rec, "Purchase Order data extracted successfully.")) {
        clear();
        setOpen(false);
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? `Could not analyze the Purchase Order: ${e.message}` : "Could not analyze the Purchase Order. Please try again.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function useExisting() {
    if (!existing) return;
    if (applyPo(existing, "Filled from the saved Purchase Order — no new extraction needed.")) {
      clear();
      setOpen(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        setOpen(o);
        if (!o) clear();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <ScanText className="h-4 w-4" /> Import Data from Image
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload Your Purchase Order</DialogTitle>
          <DialogDescription>
            The PO is read once and saved, then it fills this {DOC_LABEL[doc.type]}. Use it again later from “Use Existing PO Data”.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          className="hidden"
          aria-label="Purchase order file"
          accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => choose(e.target.files?.[0])}
        />

        {!picked ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              choose(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-10 text-center transition-colors",
              dragging ? "border-primary bg-primary/5" : "border-border bg-surface hover:border-primary/60",
            )}
          >
            <Upload className="h-7 w-7 text-muted-foreground" />
            <p className="text-sm font-medium">Drag your PO here, or click to choose</p>
            <p className="text-xs text-muted-foreground">JPG, JPEG, PNG, WEBP or PDF — up to {PO_MAX_BYTES / 1048576} MB</p>
          </div>
        ) : (
          <div className="space-y-3 rounded-lg border bg-surface p-3">
            <div className="flex items-start gap-2">
              {picked.mime === "application/pdf" ? <FileText className="mt-0.5 h-4 w-4 shrink-0" /> : <FileImage className="mt-0.5 h-4 w-4 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={picked.file.name}>{picked.file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {(picked.file.size / 1024).toFixed(0)} KB{picked.pages ? ` · ${picked.pages} page${picked.pages > 1 ? "s" : ""} (all are read)` : ""}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => inputRef.current?.click()} disabled={busy}>
                <RefreshCw className="h-3.5 w-3.5" /> Replace
              </Button>
              <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={clear} disabled={busy}>
                <X className="h-3.5 w-3.5" /> Remove
              </Button>
            </div>
            <div className="flex max-h-72 justify-center overflow-hidden rounded-md border bg-card">
              {picked.url ? (
                <img src={picked.url} alt="Uploaded purchase order" className="max-h-72 object-contain" />
              ) : (
                <canvas ref={canvasRef} aria-label="First page of the PDF" className="max-h-72 max-w-full object-contain" />
              )}
            </div>
          </div>
        )}

        {existing && (
          <Alert>
            <History className="h-4 w-4" />
            <AlertTitle>This PO was already extracted</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>
                Saved on {fmtDate(existing.created_at)}
                {existing.data.po_number ? ` as PO ${existing.data.po_number}` : ""}. Use the saved data to avoid reading it again.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={useExisting}>Use Saved Data</Button>
                <Button size="sm" variant="outline" onClick={() => run(true)} disabled={busy}>Extract Again</Button>
              </div>
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Could not extract</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => run(false)} disabled={!picked || busy || !!existing}>
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Analyzing Purchase Order...
              </>
            ) : error ? (
              "Try Again"
            ) : (
              "Extract Data"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PoHistoryDialog({ doc, onImport }: { doc: DocumentRecord; onImport: (next: DocumentRecord) => void }) {
  const applyPo = useApplyPo(doc, onImport);
  const [open, setOpen] = useState(false);
  const [records, setRecords] = useState<PoRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [viewing, setViewing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function load() {
    try {
      setRecords(await poRepository.list());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saved POs could not be read.");
    }
  }

  useEffect(() => {
    if (open) void load();
  }, [open]);

  async function remove(id: string) {
    try {
      await poRepository.remove(id);
      setConfirmDelete(null);
      await load();
      toast.message("Saved PO deleted. Documents already filled from it are not changed.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete.");
    }
  }

  const s = q.trim().toLowerCase();
  const shown = s
    ? records.filter((r) => [r.data.po_number, r.data.customer.company_name, r.source.file_name, r.data.po_date].some((v) => v?.toLowerCase().includes(s)))
    : records;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <History className="h-4 w-4" /> Use Existing PO Data
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>PO History</DialogTitle>
          <DialogDescription>Purchase Orders you already extracted. Using one fills this {DOC_LABEL[doc.type]} without reading the PO again.</DialogDescription>
        </DialogHeader>

        {records.length > 0 && <Input placeholder="Search PO number, customer or file…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search saved POs" />}

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!error && records.length === 0 && (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
            No saved POs yet. Use “Import Data from Image” to extract your first one.
          </p>
        )}

        <ul className="space-y-2">
          {shown.map((r) => (
            <li key={r.id} className="rounded-lg border bg-surface p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{r.data.po_number ? `PO ${r.data.po_number}` : "PO (no number)"}</p>
                  <p className="truncate">{r.data.customer.company_name ?? "Customer not found"}</p>
                  <p className="text-xs text-muted-foreground">
                    PO date: {r.data.po_date ?? "—"} · Extracted {fmtDate(r.created_at)} · {r.data.items.length} product{r.data.items.length === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => applyPo(r, `Filled from PO ${r.data.po_number ?? r.source.file_name}.`) && setOpen(false)}>
                    Use
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setViewing(viewing === r.id ? null : r.id)} aria-expanded={viewing === r.id}>
                    {viewing === r.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} View
                  </Button>
                  {confirmDelete === r.id ? (
                    <>
                      <Button size="sm" variant="destructive" onClick={() => remove(r.id)}>Delete</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>Keep</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" aria-label="Delete saved PO" onClick={() => setConfirmDelete(r.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
              {viewing === r.id && <PoDetails rec={r} />}
            </li>
          ))}
        </ul>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PoDetails({ rec }: { rec: PoRecord }) {
  const d = rec.data;
  const c = d.customer;
  const rows: [string, string | null][] = [
    ["File", rec.source.file_name],
    ["Customer", c.company_name],
    ["Contact", [c.contact_person, c.phone, c.email].filter(Boolean).join(" · ") || null],
    ["Address", c.address],
    ["TRN", c.trn],
    ["Reference", d.reference],
    ["Quotation ref.", d.quotation_ref],
    ["Project ID", d.project_id],
    ["Delivery", [d.delivery_address, d.delivery_date].filter(Boolean).join(" · ") || null],
    ["Payment terms", d.payment_terms],
    ["Totals on PO", [d.subtotal !== null ? `Subtotal ${formatMoney(d.subtotal)}` : null, d.vat_amount !== null ? `VAT ${formatMoney(d.vat_amount)}` : null, d.grand_total !== null ? `Total ${formatMoney(d.grand_total)}` : null].filter(Boolean).join(" · ") || null],
    ["Notes", d.notes],
  ];
  return (
    <div className="mt-3 space-y-3 border-t pt-3 text-xs">
      <dl className="grid grid-cols-[110px_1fr] gap-x-2 gap-y-1">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="whitespace-pre-line break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 pr-2">#</th>
              <th className="py-1 pr-2">Description</th>
              <th className="py-1 pr-2 text-right">Qty</th>
              <th className="py-1 pr-2 text-right">Unit price</th>
              <th className="py-1 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {d.items.map((it, i) => (
              <tr key={i} className="border-t align-top">
                <td className="py-1 pr-2">{i + 1}</td>
                <td className="py-1 pr-2">
                  {it.description ?? it.item_code}
                  {it.item_code && it.description ? <span className="text-muted-foreground"> ({it.item_code})</span> : null}
                </td>
                <td className="tabular py-1 pr-2 text-right">{it.quantity ?? "—"} {it.unit ?? ""}</td>
                <td className="tabular py-1 pr-2 text-right">{it.unit_price !== null ? formatMoney(it.unit_price) : "—"}</td>
                <td className="tabular py-1 text-right">{it.amount !== null ? formatMoney(it.amount) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
