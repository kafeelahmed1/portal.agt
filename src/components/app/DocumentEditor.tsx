import { useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Check, ChevronsUpDown, Download, FileCheck2, Plus, RotateCcw, Save, Trash2, UserPlus, Eye, PencilLine, ChevronUp, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Field, NumberInput, Section } from "./fields";
import { PdfPreview } from "./PdfPreview";
import { StatusBadge } from "./StatusBadge";
import { EmailComposeDialog } from "./EmailComposeDialog";
import { JsonImportDialog } from "./JsonImportDialog";
import { PoHistoryDialog, PoImageImportDialog } from "./PoImportDialogs";
import { usePdfBytes } from "@/hooks/use-pdf-bytes";
import { blankDocument, blankItem, newId, DEFAULT_PO_LABEL, DEFAULT_PROJECT_LABEL } from "@/lib/defaults";
import { computeTotals, formatMoney, lineAmount } from "@/lib/calc";
import { DOC_LABEL, type CustomerInfo, type DocumentRecord, type DocStatus, type LineItem, type Settings } from "@/lib/types";
import { useCustomers, useDocuments, useSaveCustomer, useSaveDocument, useSaveSettings } from "@/lib/queries";
import { downloadBytes, downloadDocumentPdf, pdfFileName } from "@/lib/pdf";
import { cn } from "@/lib/utils";
import { validateDocument } from "@/lib/document-validation";
import { useAccount } from "./AccountControls";

interface Props {
  initial: DocumentRecord;
  settings: Settings;
  isNew: boolean;
  /** The auto-generated number offered for a new document, if any. */
  autoNumber: string | null;
}

export function DocumentEditor({ initial, settings, isNew, autoNumber }: Props) {
  const navigate = useNavigate();
  const [doc, setDoc] = useState<DocumentRecord>(initial);
  const [saveToCustomers, setSaveToCustomers] = useState(true);
  const [tab, setTab] = useState<"form" | "preview">("form");
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const account = useAccount();
  const { data: customers = [] } = useCustomers();
  const { data: documents = [] } = useDocuments();
  const saveDoc = useSaveDocument();
  const saveCustomer = useSaveCustomer();
  const saveSettings = useSaveSettings();
  const { bytes, busy, error } = usePdfBytes(doc, settings);

  const priced = doc.type !== "delivery_note";
  const totals = useMemo(() => computeTotals(doc.items, doc.discount, doc.vat_enabled, doc.vat_rate), [doc.items, doc.discount, doc.vat_enabled, doc.vat_rate]);

  const set = <K extends keyof DocumentRecord>(k: K, v: DocumentRecord[K]) => setDoc((d) => ({ ...d, [k]: v }));
  const setCustomer = <K extends keyof CustomerInfo>(k: K, v: string) =>
    setDoc((d) => ({ ...d, customer: { ...d.customer, [k]: v } }));
  const setItem = (id: string, patch: Partial<LineItem>) =>
    setDoc((d) => ({ ...d, items: d.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));
  const importDoc = (next: DocumentRecord) => setDoc(current => ({ ...next, number: current.cloud_saved ? current.number : next.number, automatic_number: current.cloud_saved || next.number !== current.number ? false : current.automatic_number === true }));
  const moveItem = (idx: number, dir: -1 | 1) =>
    setDoc((d) => {
      const items = [...d.items];
      const j = idx + dir;
      if (j < 0 || j >= items.length) return d;
      const a = items[idx]; const b = items[j];
      if (!a || !b) return d;
      [items[idx], items[j]] = [b, a];
      return { ...d, items };
    });

  const linkedCustomer = customers.find((c) => c.id === doc.customer_id) ?? null;

  async function persist(status: DocStatus): Promise<DocumentRecord | null> {
    if (submitting.current) return null;
    if (doc.type !== "quotation" && !account.user) { account.openSignIn(); toast.error("Sign in to save invoices and delivery notes."); return null; }
    const validation = validateDocument(doc);
    if (validation) { toast.error(validation); return null; }
    const number = doc.cloud_saved ? initial.number : doc.number.trim();
    if (!number) {
      toast.error("Please enter a document number.");
      return null;
    }
    if (!doc.customer.company_name.trim()) {
      toast.error("Please enter the customer company name.");
      return null;
    }
    const clash = documents.find((d) => d.type === doc.type && d.id !== doc.id && d.number.trim().toLowerCase() === number.toLowerCase());
    if (clash && !doc.automatic_number) {
      toast.error(`${DOC_LABEL[doc.type]} number ${number} is already used. Please choose another number.`);
      return null;
    }
    submitting.current = true;
    setSaving(true);
    try {
      let customerId = doc.customer_id;
      if (!customerId && saveToCustomers) {
        const existing = customers.find((c) => c.company_name.trim().toLowerCase() === doc.customer.company_name.trim().toLowerCase());
        if (existing) customerId = existing.id;
        else {
          const now = new Date().toISOString();
          const c = await saveCustomer.mutateAsync({ ...doc.customer, id: newId(), created_at: now, updated_at: now });
          customerId = c.id;
        }
      }
      const saved = await saveDoc.mutateAsync({ ...doc, number, status, customer_id: customerId, pdf_settings: settings });
      if (doc.type === "quotation" && isNew && autoNumber && number === autoNumber) {
        const rule = settings.numbering[doc.type];
        await saveSettings.mutateAsync({ ...settings, numbering: { ...settings.numbering, [doc.type]: { ...rule, next: rule.next + 1 } } });
      }
      setDoc(saved);
      return saved;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the document.");
      return null;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  async function onSaveDraft() {
    const saved = await persist(doc.status === "issued" ? "issued" : "draft");
    if (!saved) return;
    toast.success("Document saved successfully.");
    if (isNew) navigate({ to: "/edit/$id", params: { id: saved.id }, replace: true });
  }

  async function onGenerate() {
    const saved = await persist("issued");
    if (!saved) return;
    toast.success(`${DOC_LABEL[saved.type]} ${saved.number} generated.`, {
      action: { label: "Download PDF", onClick: () => downloadDocumentPdf(saved, settings) },
    });
    if (isNew) navigate({ to: "/edit/$id", params: { id: saved.id }, replace: true });
  }

  function onDownload() {
    if (bytes && !busy) downloadBytes(bytes, pdfFileName(doc));
    else downloadDocumentPdf(doc, settings).catch((e) => toast.error(String(e)));
  }

  function onReset() {
    if (isNew) {
      const fresh = blankDocument(doc.type, settings);
      setDoc({ ...fresh, id: doc.id, number: doc.number });
    } else setDoc(initial);
    toast.message("Form reset.");
  }

  function pickCustomer(id: string) {
    const c = customers.find((x) => x.id === id);
    if (!c) return;
    setDoc((d) => ({
      ...d,
      customer_id: c.id,
      customer: { company_name: c.company_name, contact_person: c.contact_person, address: c.address, email: c.email, phone: c.phone, trn: c.trn },
    }));
  }

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="sm">
            <RotateCcw className="h-4 w-4" /> Reset Form
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset this form?</AlertDialogTitle>
            <AlertDialogDescription>
              {isNew ? "All fields will be cleared." : "Unsaved changes will be lost and the last saved version restored."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onReset}>Reset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Button variant={doc.type === "quotation" ? "outline" : "brand"} size="sm" onClick={onSaveDraft} disabled={saving}>
        <Save className="h-4 w-4" /> {saving ? "Saving…" : doc.type === "quotation" ? "Save Draft" : "Save"}
      </Button>
      <Button variant="outline" size="sm" onClick={onGenerate} disabled={saving}>
        <FileCheck2 className="h-4 w-4" /> Generate PDF
      </Button>
      <Button size="sm" onClick={onDownload}>
        <Download className="h-4 w-4" /> Download PDF
      </Button>
      <EmailComposeDialog doc={doc} settings={settings} />
    </div>
  );

  const form = (
    <div className="space-y-4">
      {/* Customer */}
      <Section
        title="Customer"
        action={
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 max-w-[220px] justify-between gap-2">
                <span className="truncate">{linkedCustomer ? linkedCustomer.company_name : "Select saved customer"}</span>
                <ChevronsUpDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[300px] p-0" align="end">
              <Command>
                <CommandInput placeholder="Search customers…" />
                <CommandList>
                  <CommandEmpty>No saved customers yet.</CommandEmpty>
                  <CommandGroup>
                    {customers.map((c) => (
                      <CommandItem key={c.id} value={`${c.company_name} ${c.contact_person}`} onSelect={() => pickCustomer(c.id)}>
                        <Check className={cn("h-4 w-4", c.id === doc.customer_id ? "opacity-100" : "opacity-0")} />
                        <span className="truncate">{c.company_name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Customer company name *" htmlFor="c-name" className="sm:col-span-2">
            <Input id="c-name" value={doc.customer.company_name} onChange={(e) => { setCustomer("company_name", e.target.value); if (doc.customer_id) set("customer_id", null); }} placeholder="e.g. AG Engineering and Power Contracting L.L.C" />
          </Field>
          <Field label="Contact person" htmlFor="c-contact">
            <Input id="c-contact" value={doc.customer.contact_person} onChange={(e) => setCustomer("contact_person", e.target.value)} />
          </Field>
          <Field label="Phone number" htmlFor="c-phone">
            <Input id="c-phone" value={doc.customer.phone} onChange={(e) => setCustomer("phone", e.target.value)} />
          </Field>
          <Field label="Email" htmlFor="c-email">
            <Input id="c-email" type="email" value={doc.customer.email} onChange={(e) => setCustomer("email", e.target.value)} />
          </Field>
          {doc.type !== "delivery_note" ? (
            <Field label={doc.type === "tax_invoice" ? "Customer TRN" : "TRN number (if applicable)"} htmlFor="c-trn">
              <Input id="c-trn" value={doc.customer.trn} onChange={(e) => setCustomer("trn", e.target.value)} />
            </Field>
          ) : (
            <div />
          )}
          <Field label="Customer address" htmlFor="c-addr" className="sm:col-span-2">
            <Textarea id="c-addr" rows={2} value={doc.customer.address} onChange={(e) => setCustomer("address", e.target.value)} />
          </Field>
        </div>
        <div className="mt-3 flex flex-col gap-2 border-t pt-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2">
            <Switch checked={doc.show_contact} onCheckedChange={(v) => set("show_contact", v)} />
            <span>{doc.type === "tax_invoice" ? "Print contact person & phone under the client name" : "Print contact person, address & phone under the name"}</span>
          </label>
          {!doc.customer_id && (
            <label className="flex items-center gap-2 text-muted-foreground">
              <Checkbox checked={saveToCustomers} onCheckedChange={(v) => setSaveToCustomers(v === true)} />
              <UserPlus className="h-3.5 w-3.5" /> Save to customer list
            </label>
          )}
        </div>
      </Section>

      {/* Document info */}
      <Section title={`${DOC_LABEL[doc.type]} details`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`${DOC_LABEL[doc.type]} number *`} htmlFor="d-num" hint={isNew && autoNumber && doc.number === autoNumber ? "Auto-generated — you can change it" : undefined}>
            <Input id="d-num" value={doc.number} disabled={doc.cloud_saved || (!isNew && doc.type !== "quotation")} onChange={(e) => setDoc(d => ({ ...d, number: e.target.value, automatic_number: false }))} className="font-mono" />
            {isNew && doc.type !== "quotation" && <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Checkbox checked={doc.automatic_number === true} onCheckedChange={v => set("automatic_number", v === true)} /> Automatic number on save</label>}
          </Field>
          <Field label={doc.type === "delivery_note" ? "Delivery date" : doc.type === "tax_invoice" ? "Invoice date" : "Quotation date"} htmlFor="d-date">
            <Input id="d-date" type="date" value={doc.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          {doc.type === "quotation" && (
            <Field label="Validity" htmlFor="d-valid" hint="Pick a date or type e.g. One Week">
              <div className="flex gap-2">
                <Input id="d-valid" value={doc.validity} onChange={(e) => set("validity", e.target.value)} />
                <Input
                  type="date"
                  aria-label="Valid until date"
                  className="w-[150px]"
                  onChange={(e) => {
                    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.target.value);
                    if (m) set("validity", `${m[3]}-${m[2]}-${m[1]}`);
                  }}
                />
              </div>
            </Field>
          )}
          {doc.type === "tax_invoice" ? (
            <div className="space-y-3 rounded-md border border-dashed p-3 sm:col-span-2">
              <p className="text-xs text-muted-foreground">Yellow reference bar under the client — you can rename both titles.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Left box title" htmlFor="d-po-label">
                  <Input id="d-po-label" value={doc.po_label ?? DEFAULT_PO_LABEL} onChange={(e) => set("po_label", e.target.value)} />
                </Field>
                <Field label="Left box value" htmlFor="d-ref">
                  <Input id="d-ref" value={doc.reference} onChange={(e) => set("reference", e.target.value)} placeholder="e.g. PO# PO6221-0010078" />
                </Field>
                <Field label="Right box title" htmlFor="d-project-label">
                  <Input id="d-project-label" value={doc.project_label ?? DEFAULT_PROJECT_LABEL} onChange={(e) => set("project_label", e.target.value)} />
                </Field>
                <Field label="Right box value" htmlFor="d-project">
                  <Input id="d-project" value={doc.project_id ?? ""} onChange={(e) => set("project_id", e.target.value)} placeholder="e.g. 727249" />
                </Field>
              </div>
            </div>
          ) : (
            <Field label={doc.type === "delivery_note" ? "PO No." : "RQ / Reference no. (optional)"} htmlFor="d-ref">
              <Input id="d-ref" value={doc.reference} onChange={(e) => set("reference", e.target.value)} />
            </Field>
          )}
          {doc.type !== "quotation" && (
            <Field label="Quotation ref." htmlFor="d-qref" hint={doc.type === "tax_invoice" ? "Printed under the date when filled" : undefined}>
              <Input id="d-qref" value={doc.quotation_ref} onChange={(e) => set("quotation_ref", e.target.value)} />
            </Field>
          )}
          {doc.type === "tax_invoice" && (
            <Field label="Due date (optional)" htmlFor="d-due">
              <Input id="d-due" type="date" value={doc.due_date} onChange={(e) => set("due_date", e.target.value)} />
            </Field>
          )}
          {doc.type === "delivery_note" && (
            <Field label="Delivery address (printed if filled)" htmlFor="d-daddr" className="sm:col-span-2">
              <Textarea id="d-daddr" rows={2} value={doc.delivery_address} onChange={(e) => set("delivery_address", e.target.value)} />
            </Field>
          )}
        </div>
      </Section>

      {/* Items */}
      <Section
        title="Products"
        action={
          <Button size="sm" variant="secondary" onClick={() => set("items", [...doc.items, blankItem()])}>
            <Plus className="h-4 w-4" /> Add Product
          </Button>
        }
      >
        <div className="space-y-3">
          {doc.items.map((it, idx) => (
            <div key={it.id} className="rounded-md border bg-surface p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">S/N {idx + 1}</span>
                <div className="flex items-center gap-0.5">
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Move up" disabled={idx === 0} onClick={() => moveItem(idx, -1)}>
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Move down" disabled={idx === doc.items.length - 1} onClick={() => moveItem(idx, 1)}>
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-destructive hover:text-destructive"
                    onClick={() => set("items", doc.items.filter((x) => x.id !== it.id))}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove Product
                  </Button>
                </div>
              </div>
              <div className="grid gap-2">
                <Input aria-label="Description" placeholder="Description (printed in bold)" value={it.description} onChange={(e) => setItem(it.id, { description: e.target.value })} className="bg-card font-medium" />
                <Textarea aria-label="Specification" placeholder="Specification lines (optional) — brand, model, size…" rows={2} value={it.details} onChange={(e) => setItem(it.id, { details: e.target.value })} className="bg-card text-sm" />
                <div className={cn("grid gap-2", priced ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>
                  <Field label="Quantity">
                    <NumberInput aria-label="Quantity" value={it.quantity} min={0} onChange={(n) => setItem(it.id, { quantity: n })} className="bg-card" />
                  </Field>
                  <Field label="Unit">
                    <Input aria-label="Unit" value={it.unit} onChange={(e) => setItem(it.id, { unit: e.target.value })} className="bg-card" list="unit-options" />
                  </Field>
                  {priced && (
                    <>
                      <Field label="Unit price (AED)">
                        <NumberInput aria-label="Unit price" value={it.unit_price} min={0} onChange={(n) => setItem(it.id, { unit_price: n })} className="bg-card" />
                      </Field>
                      <Field label="Amount (AED)">
                        <div className="tabular flex h-9 items-center justify-end rounded-md border bg-muted px-3 text-sm font-semibold">{formatMoney(lineAmount(it))}</div>
                      </Field>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
          {doc.items.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No products yet. Click “Add Product”.</p>}
          <datalist id="unit-options">
            {["Nos.", "Pcs", "Set", "Box", "Pkt", "Roll", "Mtr", "Kg", "Ltr", "Pair", "Lot", "Job"].map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </div>
      </Section>

      {/* Totals */}
      {priced && (
        <Section title="Totals">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Discount (AED, optional)">
              <NumberInput value={doc.discount} min={0} onChange={(n) => set("discount", n)} />
            </Field>
            <Field label="VAT rate (%)">
              <div className="flex items-center gap-3">
                <NumberInput value={doc.vat_rate} min={0} onChange={(n) => set("vat_rate", n)} disabled={!doc.vat_enabled} />
                <label className="flex shrink-0 items-center gap-2 text-sm">
                  <Switch checked={doc.vat_enabled} onCheckedChange={(v) => set("vat_enabled", v)} /> VAT
                </label>
              </div>
            </Field>
          </div>
          <dl className="tabular mt-4 space-y-1.5 rounded-md bg-surface p-3 text-sm">
            <Row label="Subtotal" value={totals.subtotal} />
            {totals.discount > 0 && <Row label="Discount" value={-totals.discount} />}
            {totals.discount > 0 && <Row label="Amount before VAT" value={totals.taxable} />}
            {doc.vat_enabled && <Row label={`VAT (${doc.vat_rate}%)`} value={totals.vat} />}
            <div className="flex justify-between border-t pt-2 text-base font-semibold text-primary">
              <dt>Grand Total (AED)</dt>
              <dd>{formatMoney(totals.total)}</dd>
            </div>
          </dl>
        </Section>
      )}

      {/* Bottom section */}
      <Section title={doc.type === "quotation" ? "Notes & terms" : doc.type === "tax_invoice" ? "Payment & notes" : "Signatures & notes"}>
        <div className="grid gap-3">
          {doc.type === "quotation" && (
            <Field label="Terms & conditions (one per line, numbered automatically)" htmlFor="d-terms">
              <Textarea id="d-terms" rows={7} value={doc.terms} onChange={(e) => set("terms", e.target.value)} className="text-sm" />
            </Field>
          )}
          {doc.type === "tax_invoice" && (
            <Field label="Payment terms (printed under bank details)" htmlFor="d-pay">
              <Textarea id="d-pay" rows={2} value={doc.payment_terms} onChange={(e) => set("payment_terms", e.target.value)} />
            </Field>
          )}
          {doc.type === "delivery_note" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Received by (optional — or leave for handwriting)" htmlFor="d-recv">
                <Input id="d-recv" value={doc.received_by} onChange={(e) => set("received_by", e.target.value)} />
              </Field>
              <Field label="Delivered by (optional — driver / staff name)" htmlFor="d-deliv">
                <Input id="d-deliv" value={doc.delivered_by} onChange={(e) => set("delivered_by", e.target.value)} />
              </Field>
              <p className="text-xs text-muted-foreground sm:col-span-2">The customer signature, date and company stamp lines are printed blank for signing, exactly as on your template. Your signature and stamp are printed automatically.</p>
            </div>
          )}
          <Field label="Notes (optional, printed at the bottom)" htmlFor="d-notes">
            <Textarea id="d-notes" rows={2} value={doc.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>
      </Section>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-6">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {isNew ? `New ${DOC_LABEL[doc.type]}` : `${DOC_LABEL[doc.type]} ${doc.number}`}
            </h1>
            {!isNew && <StatusBadge status={doc.status} />}
          </div>
          <p className="text-sm text-muted-foreground">Fill in the form — the preview updates as you type.</p>
        </div>
        {actions}
      </div>

      <Section title="Document design">
        <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Document template">
          {([
            ["corporate", "Template 1 · Corporate", "Default · Original navy & gold letterhead"],
            ["minimalist", "Template 2 · Premium Corporate", "Modern · Bold navy panels & gold accents"],
          ] as const).map(([value, label, description]) => (
            <button key={value} type="button" aria-pressed={(doc.pdf_template ?? "corporate") === value}
              onClick={() => set("pdf_template", value)}
              className={cn("flex min-w-0 items-center gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", (doc.pdf_template ?? "corporate") === value ? "border-primary bg-primary/5" : "bg-card hover:bg-muted")}>
              <span aria-hidden className="flex h-14 w-10 shrink-0 flex-col gap-1 rounded-sm border bg-card p-1.5 shadow-sm">
                <span className={cn("bg-primary", value === "corporate" ? "h-1.5" : "h-3")} /><span className="h-1 bg-accent" />
                <span className="mt-1 h-px bg-border" /><span className="h-px bg-border" /><span className="h-px bg-border" />
                <span className="mt-auto h-1 bg-primary" />
              </span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted-foreground">{description}</span></span>
              {(doc.pdf_template ?? "corporate") === value && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Same logo, signature and stamp · A4 print-ready · Applied to preview, PDF and email attachment.</p>
      </Section>

      <div className="animate-fade-up mb-4 flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className="bg-brand-gradient h-4 w-1 rounded-full" aria-hidden />
          <span className="font-semibold text-primary">Fill this {DOC_LABEL[doc.type]}</span>
          <span className="hidden text-muted-foreground md:inline">— type it in, or fill it from:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <JsonImportDialog doc={doc} onImport={importDoc} />
          <PoImageImportDialog doc={doc} settings={settings} onImport={importDoc} />
          <PoHistoryDialog doc={doc} onImport={importDoc} />
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "form" | "preview")} className="mb-3 lg:hidden">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="form"><PencilLine className="h-4 w-4" /> Form</TabsTrigger>
          <TabsTrigger value="preview"><Eye className="h-4 w-4" /> Preview</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className={cn(tab === "form" ? "block" : "hidden", "lg:block")}>{form}</div>
        <div className={cn(tab === "preview" ? "block" : "hidden", "lg:block")}>
          <div className="lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-auto lg:rounded-lg">
            <div className="rounded-xl border bg-muted/60 p-3 shadow-card sm:p-5">
              <PdfPreview bytes={bytes} busy={busy} error={error} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <dt>{label}</dt>
      <dd className="text-foreground">{value < 0 ? `- ${formatMoney(-value)}` : formatMoney(value)}</dd>
    </div>
  );
}
