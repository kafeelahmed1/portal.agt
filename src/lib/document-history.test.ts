import { describe, expect, it } from 'vitest';
import { filterHistory } from './document-history';
import { blankDocument, DEFAULT_SETTINGS } from './defaults';
const invoice = { ...blankDocument('tax_invoice', DEFAULT_SETTINGS), id: 'a', number: 'INV-AGT-00010', date: '2026-11-21', customer: { ...blankDocument('tax_invoice', DEFAULT_SETTINGS).customer, company_name: 'Test Trading' } };
const older = { ...invoice, id: 'b', number: 'INV-AGT-00011', date: '2026-11-20' };
const dn = { ...blankDocument('delivery_note', DEFAULT_SETTINGS), id: 'dn', number: 'DN-AGT-00010' };
const f = { type: 'tax_invoice', search: '', from: '', to: '', order: 'newest' };
describe('Document History rules', () => {
  it('separates invoices and delivery notes', () => { expect(filterHistory([invoice,dn], f).map(d => d.id)).toEqual(['a']); expect(filterHistory([invoice,dn], { ...f, type: 'delivery_note' }).map(d => d.id)).toEqual(['dn']); });
  it('searches serial number', () => { expect(filterHistory([invoice,older], { ...f, search: 'INV-AGT-00011' }).map(d => d.id)).toEqual(['b']); });
  it('searches customer names', () => { expect(filterHistory([invoice,{ ...older, customer: { ...older.customer, company_name: 'Other' } }], { ...f, search: 'test trading' }).map(d => d.id)).toEqual(['a']); });
  it('searches dates', () => { expect(filterHistory([invoice,older], { ...f, search: '21-11-2026' }).map(d => d.id)).toEqual(['a']); });
  it('applies inclusive date bounds', () => { expect(filterHistory([invoice,older], { ...f, from: '2026-11-21', to: '2026-11-21' }).map(d => d.id)).toEqual(['a']); });
  it('sorts newest and oldest first', () => { expect(filterHistory([older,invoice], f).map(d => d.id)).toEqual(['a','b']); expect(filterHistory([older,invoice], { ...f, order: 'oldest' }).map(d => d.id)).toEqual(['b','a']); });
});