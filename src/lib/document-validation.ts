import type { DocumentRecord } from './types';
export function validateDocument(doc: DocumentRecord): string | null {
  if (!doc.customer.company_name.trim()) return 'Please enter the customer company name.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(doc.date) || !Number.isFinite(Date.parse(doc.date))) return 'Please enter a valid document date.';
  if (!doc.items.length) return 'Add at least one product.';
  if (doc.items.some(i => !i.description.trim() || !Number.isFinite(i.quantity) || i.quantity <= 0 || !Number.isFinite(i.unit_price) || i.unit_price < 0)) return 'Each product needs a description, positive quantity and nonnegative price.';
  if (!Number.isFinite(doc.discount) || doc.discount < 0 || !Number.isFinite(doc.vat_rate) || doc.vat_rate < 0) return 'Discount and VAT cannot be negative.';
  if (doc.type !== 'quotation' && !doc.automatic_number && !doc.cloud_saved) {
    const prefix = doc.type === 'tax_invoice' ? 'INV-AGT-' : 'DN-AGT-';
    const digits = doc.number.trim().toUpperCase().slice(prefix.length);
    if (!doc.number.trim().toUpperCase().startsWith(prefix) || !/^\d{5,}$/.test(digits) || BigInt(digits).toString().padStart(5, '0') !== digits) return `Use ${prefix}00010 format with at least five digits.`;
  }
  return null;
}
