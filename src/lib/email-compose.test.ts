import { describe, expect, it, vi } from 'vitest';
import { blankDocument, DEFAULT_SETTINGS } from './defaults';
import { DOC_TYPES, type DocType } from './types';
import {
  createEmailFile,
  emailCompanyForDocument,
  emailMessageWithSignature,
  hostingerMailboxForDocument,
  initialEmailFields,
  prepareEmailAttachment,
  type EmailCompany,
} from './email-compose';

vi.mock('./pdf', () => ({
  buildPdf: vi.fn(async (doc: { number: string; items: { description: string }[] }) => new TextEncoder().encode(`%PDF-1.7\n${doc.number}\n${doc.items[0]?.description ?? ''}`)),
  pdfFileName: (doc: { number: string }) => `${doc.number}.pdf`,
}));

const company: EmailCompany = {
  name: 'AIN GENERAL TRADING LLC',
  address: 'Sharjah Media City, Sharjah - UAE',
  trn: '100000000000003',
  email: 'sales@aingeneraltrading.com',
  logoUrl: 'https://example.com/ain-logo.png',
};

function decodedHtml(file: string): string {
  const encoded = file.split('Content-Type: text/html; charset=UTF-8')[1]?.split('\r\n\r\n')[1]?.split('\r\n--')[0]?.replace(/\r\n/g, '');
  if (!encoded) throw new Error('Missing HTML email body');
  return new TextDecoder().decode(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)));
}

describe('Email attachments', () => {
  it.each(DOC_TYPES)('includes the exact %s PDF even when all email fields are blank', async type => {
    const doc = blankDocument(type, DEFAULT_SETTINGS);
    const attachment = await prepareEmailAttachment(doc, DEFAULT_SETTINGS);
    const file = createEmailFile({ to: '', cc: '', bcc: '', subject: '', message: '' }, attachment, company);
    const encoded = file.split('Content-Disposition: attachment;')[1]?.split('\r\n\r\n')[1]?.split('\r\n--')[0]?.replace(/\r\n/g, '');
    if (!encoded) throw new Error('Missing PDF payload');
    expect(Array.from(atob(encoded), c => c.charCodeAt(0))).toEqual(Array.from(attachment.bytes));
    expect(file).toContain('X-Unsent: 1');
    expect(file).not.toContain('\r\nTo:');
  });

  it('regenerates the selected latest document rather than reusing an earlier attachment', async () => {
    const doc = blankDocument('tax_invoice', DEFAULT_SETTINGS);
    doc.number = 'INV-LATEST-01';
    const first = await prepareEmailAttachment(doc, DEFAULT_SETTINGS);
    doc.number = 'INV-LATEST-02';
    const second = await prepareEmailAttachment(doc, DEFAULT_SETTINGS);
    expect(new TextDecoder().decode(first.bytes)).toContain('INV-LATEST-01');
    expect(new TextDecoder().decode(second.bytes)).toContain('INV-LATEST-02');
    expect(second.filename).toBe('INV-LATEST-02.pdf');
    expect(second.bytes).not.toEqual(first.bytes);
  });

  it('captures a snapshot without mutating document, totals, number or settings', async () => {
    const doc = blankDocument('delivery_note', DEFAULT_SETTINGS);
    const original = structuredClone(doc);
    const settings = structuredClone(DEFAULT_SETTINGS);
    const pending = prepareEmailAttachment(doc, settings);
    expect(doc).toEqual(original);
    expect(settings).toEqual(DEFAULT_SETTINGS);
    doc.number = 'CHANGED-AFTER-CLICK';
    const attachment = await pending;
    expect(new TextDecoder().decode(attachment.bytes)).toContain(original.number);
    expect(new TextDecoder().decode(attachment.bytes)).not.toContain('CHANGED-AFTER-CLICK');
  });

  it('keeps unavailable customer recipients, subject and message blank', () => {
    expect(initialEmailFields(blankDocument('quotation', DEFAULT_SETTINGS))).toEqual({ to: '', cc: '', bcc: '', subject: '', message: '' });
  });

  it('does not allow additional MIME headers through recipient, CC, BCC or subject fields', () => {
    const attachment = { bytes: new TextEncoder().encode('%PDF-1.7'), filename: 'invoice.pdf' };
    expect(() => createEmailFile({ to: 'customer@example.com\r\nBcc: other@example.com', cc: '', bcc: '', subject: '', message: '' }, attachment)).toThrow();
    expect(() => createEmailFile({ to: '', cc: 'first@example.com\r\nBcc: other@example.com', bcc: '', subject: '', message: '' }, attachment)).toThrow();
    expect(() => createEmailFile({ to: '', cc: '', bcc: 'first@example.com\nTo: other@example.com', subject: '', message: '' }, attachment)).toThrow();
    expect(() => createEmailFile({ to: '', cc: '', bcc: '', subject: 'Invoice\r\nBcc: other@example.com', message: '' }, attachment)).toThrow();
  });
});

describe('Email recipients and company signature', () => {
  it('supports multiple comma-separated CC and BCC recipients', () => {
    const attachment = { bytes: new TextEncoder().encode('%PDF-1.7'), filename: 'invoice.pdf' };
    const file = createEmailFile({ to: 'customer@example.com', cc: 'first@example.com, second@example.com', bcc: 'private@example.com; archive@example.com', subject: 'Invoice', message: '' }, attachment, company);
    expect(file).toContain('\r\nCc: first@example.com, second@example.com\r\n');
    expect(file).toContain('\r\nBcc: private@example.com, archive@example.com\r\n');
  });

  it('rejects malformed addresses in a multiple-recipient list', () => {
    const attachment = { bytes: new TextEncoder().encode('%PDF-1.7'), filename: 'invoice.pdf' };
    expect(() => createEmailFile({ to: '', cc: 'valid@example.com, not-an-email', bcc: '', subject: '', message: '' }, attachment)).toThrow('valid cc addresses');
  });

  it('includes the logo, company details and department email in the HTML signature', () => {
    const attachment = { bytes: new TextEncoder().encode('%PDF-1.7'), filename: 'invoice.pdf' };
    const file = createEmailFile({ to: '', cc: '', bcc: '', subject: '', message: 'Kind regards' }, attachment, company);
    const html = decodedHtml(file);
    expect(html).toContain('src="https://example.com/ain-logo.png"');
    expect(html).toContain('AIN GENERAL TRADING LLC');
    expect(html).toContain('Sharjah Media City, Sharjah - UAE');
    expect(html).toContain('TRN: 100000000000003');
    expect(html).toContain('sales@aingeneraltrading.com');
    expect(emailMessageWithSignature('Kind regards', company)).toContain('Kind regards\n\nAIN GENERAL TRADING LLC');
  });

  it.each([
    ['quotation', 'sales@aingeneraltrading.com'],
    ['tax_invoice', 'finance@aingeneraltrading.com'],
    ['delivery_note', 'finance@aingeneraltrading.com'],
  ] as [DocType, string][])('uses %s with the %s Hostinger mailbox', (type, mailbox) => {
    const doc = blankDocument(type, DEFAULT_SETTINGS);
    expect(hostingerMailboxForDocument(type)).toBe(mailbox);
    expect(emailCompanyForDocument(doc, DEFAULT_SETTINGS, company.logoUrl).email).toBe(mailbox);
  });
});
