import type { DocType, DocumentRecord, Settings } from "./types";
import { blankDocument, newId } from "./defaults";

/** Starts a new document from an existing one (duplicate, or quotation → delivery note / invoice). */
export function deriveDocument(source: DocumentRecord, type: DocType, settings: Settings): DocumentRecord {
  const base = blankDocument(type, settings);
  const same = source.type === type;
  const d: DocumentRecord = {
    ...base,
    customer_id: source.customer_id,
    customer: { ...source.customer },
    show_contact: source.show_contact,
    reference: source.reference,
    items: source.items.map((it) => ({ ...it, id: newId() })),
    discount: source.discount,
    notes: source.notes,
    source_id: source.id,
    po_record_id: source.po_record_id ?? null,
  };
  if (type !== "delivery_note") {
    d.vat_enabled = source.type === "delivery_note" ? base.vat_enabled : source.vat_enabled;
    d.vat_rate = source.type === "delivery_note" ? base.vat_rate : source.vat_rate;
  }
  if (same) {
    Object.assign(d, {
      validity: source.validity,
      quotation_ref: source.quotation_ref,
      po_label: source.po_label ?? base.po_label,
      project_label: source.project_label ?? base.project_label,
      project_id: source.project_id ?? "",
      payment_terms: source.payment_terms,
      delivery_address: source.delivery_address,
      terms: source.terms,
      delivered_by: source.delivered_by,
    });
  } else if (source.type === "quotation") {
    d.quotation_ref = source.number;
  } else {
    d.quotation_ref = source.quotation_ref;
    if (type === "delivery_note") d.delivery_address = source.delivery_address;
  }
  return d;
}
