export type DocType = "quotation" | "delivery_note" | "tax_invoice";
export type DocStatus = "draft" | "issued";

export interface CustomerInfo {
  company_name: string;
  contact_person: string;
  address: string;
  email: string;
  phone: string;
  trn: string;
}

export interface Customer extends CustomerInfo {
  id: string;
  created_at: string;
  updated_at: string;
}

export interface LineItem {
  id: string;
  description: string;
  details: string;
  quantity: number;
  unit: string;
  unit_price: number;
}

export interface Totals {
  subtotal: number;
  discount: number;
  taxable: number;
  vat: number;
  total: number;
}

export interface DocumentRecord {
  /** Presentation only; older records use the original corporate template. */
  pdf_template?: "corporate" | "minimalist";
  cloud_saved?: boolean;
  automatic_number?: boolean;
  pdf_settings?: Settings;
  id: string;
  type: DocType;
  number: string;
  status: DocStatus;
  customer_id: string | null;
  customer: CustomerInfo;
  show_contact: boolean;
  date: string; // yyyy-mm-dd
  validity: string; // quotation
  reference: string; // RQ No.
  quotation_ref: string; // delivery note / invoice
  po_label: string; // tax invoice: editable title of the left reference box (value = reference)
  project_label: string; // tax invoice: editable title of the right reference box
  project_id: string; // tax invoice: right reference box value
  due_date: string; // invoice
  payment_terms: string; // invoice
  delivery_address: string; // delivery note
  received_by: string; // delivery note
  delivered_by: string; // delivery note
  items: LineItem[];
  discount: number;
  vat_enabled: boolean;
  vat_rate: number;
  notes: string;
  terms: string; // quotation, one per line
  totals: Totals;
  source_id: string | null;
  /** Saved Purchase Order this document was filled from (the PO itself is never edited). */
  po_record_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NumberingRule {
  format: string;
  next: number;
  pad: number;
}

export interface Settings {
  numbering: Record<DocType, NumberingRule>;
  vat_rate: number;
  default_validity: string;
  quotation_terms: string;
  payment_terms: string;
  bank_account_name: string;
  bank_name: string;
  iban: string;
  currency: string;
  our_trn: string;
  supplier_name: string;
  supplier_address: string;
}

export const DOC_TYPES: DocType[] = ["quotation", "delivery_note", "tax_invoice"];

export const DOC_LABEL: Record<DocType, string> = {
  quotation: "Quotation",
  delivery_note: "Delivery Note",
  tax_invoice: "Tax Invoice",
};

export const DOC_SLUG: Record<DocType, string> = {
  quotation: "quotation",
  delivery_note: "delivery-note",
  tax_invoice: "tax-invoice",
};

export function typeFromSlug(slug: string): DocType | null {
  const hit = DOC_TYPES.find((t) => DOC_SLUG[t] === slug);
  return hit ?? null;
}
