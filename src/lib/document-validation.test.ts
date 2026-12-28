import { describe, expect, it } from 'vitest';
import { blankDocument, DEFAULT_SETTINGS } from './defaults';
import { validateDocument } from './document-validation';
const doc = blankDocument('tax_invoice', DEFAULT_SETTINGS);
const valid = { ...doc, automatic_number: false, customer: { ...doc.customer, company_name: 'Test' }, items: [{ ...doc.items[0], id: 'item', description: 'Valve', details: '', quantity: 2, unit: 'Nos.', unit_price: 100 }] };
describe('Document save rules', () => {
  it('uses exact independent invoice and DN number formats starting at 00010', () => { expect(doc.number).toBe('INV-AGT-00010'); expect(blankDocument('delivery_note', DEFAULT_SETTINGS).number).toBe('DN-AGT-00010'); });
  it('rejects manual numbers outside the exact invoice format', () => { expect(validateDocument(valid)).toBeNull(); expect(validateDocument({ ...valid, number: 'INV-10' })).not.toBeNull(); expect(validateDocument({ ...valid, number: 'DN-AGT-00010' })).not.toBeNull(); });
  it('allows numbers beyond five digits without truncating them', () => { expect(validateDocument({ ...valid, number: 'INV-AGT-100000' })).toBeNull(); });
  it('rejects ambiguous additional leading zeroes', () => { expect(validateDocument({ ...valid, number: 'INV-AGT-000010' })).not.toBeNull(); });
  it('requires a customer company name', () => { expect(validateDocument({ ...valid, customer: { ...valid.customer, company_name: '' } })).not.toBeNull(); });
  it('requires product descriptions and positive quantities', () => { expect(validateDocument({ ...valid, items: [{ ...valid.items[0], id: 'item', description: '', details: '', quantity: 0, unit: 'Nos.', unit_price: 100 }] })).not.toBeNull(); });
  it('rejects negative prices', () => { expect(validateDocument({ ...valid, items: [{ id: 'item', description: 'Valve', details: '', quantity: 2, unit: 'Nos.', unit_price: -1 }] })).not.toBeNull(); });
});