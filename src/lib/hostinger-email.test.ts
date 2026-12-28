import { describe, expect, it } from 'vitest';
import { bytesToEmailBase64, type EmailCompany, type EmailFields } from './email-compose';
import { buildHostingerMessage } from './hostinger-email';

const fields: EmailFields = {
  to: 'customer@example.com',
  cc: 'first@example.com, second@example.com',
  bcc: 'private@example.com; archive@example.com',
  subject: 'Quotation QT-0001',
  message: 'Please find the quotation attached.\n\nKind regards',
};
const company: EmailCompany = {
  name: 'AIN GENERAL TRADING LLC',
  address: 'Sharjah Media City, Sharjah - UAE',
  trn: '100000000000003',
  email: 'sales@aingeneraltrading.com',
  logoUrl: '/__l5e/assets-v1/logo.png',
};
const pdfBytes = new TextEncoder().encode('%PDF-1.7\ncurrent-document');
const logoBytes = new TextEncoder().encode('png-logo-content');
const input = {
  fields,
  company,
  pdfFilename: 'QT-0001.pdf',
  pdfBase64: bytesToEmailBase64(pdfBytes),
  logoBase64: bytesToEmailBase64(logoBytes),
  logoContentType: 'image/png',
};

describe('Hostinger direct email payload', () => {
  it('attaches the exact PDF bytes and embeds the company logo', () => {
    const payload = buildHostingerMessage(input);
    const pdf = payload.attachments[0];
    const logo = payload.attachments[1];
    expect(pdf?.filename).toBe('QT-0001.pdf');
    expect(pdf?.contentType).toBe('application/pdf');
    expect(pdf?.content).toBe(input.pdfBase64);
    expect(Array.from(atob(pdf?.content ?? ''), c => c.charCodeAt(0))).toEqual(Array.from(pdfBytes));
    expect(logo?.cid).toBe('ain-company-logo');
    expect(logo?.content).toBe(input.logoBase64);
    expect(payload.html).toContain('src="cid:ain-company-logo"');
    expect(payload.html).toContain('AIN GENERAL TRADING LLC');
    expect(payload.html).toContain(company.address);
    expect(payload.html).toContain(company.email);
  });

  it('sends all primary, CC and BCC addresses as separate recipient arrays', () => {
    const payload = buildHostingerMessage(input);
    expect(payload.to).toEqual(['customer@example.com']);
    expect(payload.cc).toEqual(['first@example.com', 'second@example.com']);
    expect(payload.bcc).toEqual(['private@example.com', 'archive@example.com']);
    expect(payload.subject).toBe('Quotation QT-0001');
    expect(payload.text).toContain('Kind regards\n\nAIN GENERAL TRADING LLC');
  });

  it('requires at least one recipient before Hostinger can accept the message', () => {
    expect(() => buildHostingerMessage({ ...input, fields: { ...fields, to: '', cc: '', bcc: '' } })).toThrow('at least one recipient');
  });

  it('rejects injected headers and non-PDF attachments', () => {
    expect(() => buildHostingerMessage({ ...input, fields: { ...fields, cc: 'valid@example.com\r\nBcc: injected@example.com' } })).toThrow('line breaks');
    expect(() => buildHostingerMessage({ ...input, pdfFilename: 'old-document.txt' })).toThrow('must be a PDF');
  });

  it('escapes message and company content in the HTML body', () => {
    const payload = buildHostingerMessage({
      ...input,
      fields: { ...fields, message: '<img src=x onerror=alert(1)>' },
      company: { ...company, name: '<script>alert(1)</script>' },
    });
    expect(payload.html).not.toContain('<script>');
    expect(payload.html).not.toContain('<img src=x');
    expect(payload.html).toContain('&lt;script&gt;');
    expect(payload.html).toContain('&lt;img src=x');
  });
});
