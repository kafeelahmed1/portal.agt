import { computeTotals, formatMoney } from "./calc";
import { importDocumentJson, type ImportResult } from "./json-import";
import type { PoData } from "./po-schema";
import type { DocType, DocumentRecord } from "./types";
import { EMPTY_CUSTOMER } from "./defaults";

const CUSTOMER: Record<DocType, (keyof PoData["customer"])[]> = {
  quotation: ["company_name", "contact_person", "address", "email", "phone", "trn"],
  delivery_note: ["company_name", "contact_person", "address", "email", "phone"],
  tax_invoice: ["company_name", "contact_person", "address", "email", "phone", "trn"],
};

/** Turns a saved PO into the existing JSON import template for one document type. */
export function poToImportJson(po: PoData, type: DocType): { json: Record<string, unknown>; warnings: string[] } {
  const priced = type !== "delivery_note";
  const warnings: string[] = [];
  const customer: Record<string, string> = {};
  for (const k of CUSTOMER[type]) {
    const v = po.customer[k];
    if (v) customer[k] = v;
  }
  const items: Record<string, unknown>[] = [];
  po.items.forEach((it, i) => {
    const description = it.description ?? it.item_code;
    if (!description) {
      warnings.push(`PO line ${i + 1} has no description and was skipped.`);
      return;
    }
    const details = [it.item_code && it.description ? `Item code: ${it.item_code}` : null, it.details].filter(Boolean).join("\n");
    const row: Record<string, unknown> = { description, details, quantity: it.quantity ?? 0, unit: it.unit ?? "" };
    if (it.quantity === null) warnings.push(`Product ${items.length + 1}: no quantity on the PO — please fill it in.`);
    if (priced) {
      row["unit_price"] = it.unit_price ?? 0;
      if (it.unit_price === null) warnings.push(`Product ${items.length + 1}: no unit price on the PO — please fill it in.`);
    }
    items.push(row);
  });

  const json: Record<string, unknown> = { type, customer, items };
  const ref = po.po_number ?? po.reference;
  if (ref) json["reference"] = ref;
  if (type !== "quotation" && po.quotation_ref) json["quotation_ref"] = po.quotation_ref;
  if (type === "delivery_note" && po.delivery_address) json["delivery_address"] = po.delivery_address;
  if (type === "tax_invoice") {
    if (po.project_id) json["project_id"] = po.project_id;
    if (po.payment_terms) json["payment_terms"] = po.payment_terms;
  }
  if (priced) {
    if (po.discount !== null && po.discount > 0) json["discount"] = po.discount;
    if (po.vat_rate !== null) {
      json["vat_enabled"] = po.vat_rate > 0;
      if (po.vat_rate > 0) json["vat_rate"] = po.vat_rate;
    }
  }
  return { json, warnings };
}

/**
 * Fills the open form from a saved PO through the existing JSON import (same rules,
 * same totals). The PO itself is never changed; the result only links to it.
 */
export function applyPoToDocument(po: PoData, poRecordId: string, current: DocumentRecord): ImportResult {
  const { json, warnings } = poToImportJson(po, current.type);
  // A PO names its own buyer: start the customer fresh so no details from another customer stay behind.
  const base = po.customer.company_name ? { ...current, customer: { ...EMPTY_CUSTOMER }, customer_id: null } : current;
  const res = importDocumentJson(JSON.stringify(json), base);
  if (!res.ok) return res;
  const doc: DocumentRecord = { ...res.doc, po_record_id: poRecordId || null };
  if (current.type !== "delivery_note") {
    const t = computeTotals(doc.items, doc.discount, doc.vat_enabled, doc.vat_rate);
    const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
    if (po.subtotal !== null && !near(po.subtotal, t.subtotal))
      warnings.push(`PO subtotal ${formatMoney(po.subtotal)} differs from the calculated ${formatMoney(t.subtotal)} — please check prices.`);
    if (po.grand_total !== null && !near(po.grand_total, t.total))
      warnings.push(`PO grand total ${formatMoney(po.grand_total)} differs from the calculated ${formatMoney(t.total)} — please check discount and VAT.`);
  }
  return { ...res, doc, warnings: [...warnings, ...res.warnings] };
}
