import { DOC_LABEL, type DocType, type DocumentRecord, type Settings } from './types';
import { buildPdf, pdfFileName } from './pdf';

export type EmailFields = { to: string; cc: string; bcc: string; subject: string; message: string };
export type EmailAttachment = { bytes: Uint8Array; filename: string };
export type EmailCompany = {
  name: string;
  address: string;
  trn: string;
  email: string;
  logoUrl: string;
};

export const EMPTY_EMAIL_FIELDS: EmailFields = { to: '', cc: '', bcc: '', subject: '', message: '' };

export function hostingerMailboxForDocument(type: DocType): string {
  return type === 'quotation' ? 'sales@aingeneraltrading.com' : 'finance@aingeneraltrading.com';
}

export function emailCompanyForDocument(doc: DocumentRecord, settings: Settings, logoUrl: string): EmailCompany {
  return {
    name: settings.supplier_name.trim(),
    address: settings.supplier_address.trim(),
    trn: settings.our_trn.trim(),
    email: hostingerMailboxForDocument(doc.type),
    logoUrl,
  };
}

export function initialEmailFields(doc: DocumentRecord): EmailFields {
  const hasCustomer = Boolean(doc.customer.company_name.trim() || doc.customer.contact_person.trim() || doc.customer.email.trim());
  const label = DOC_LABEL[doc.type];
  return {
    to: doc.customer.email.trim(),
    cc: '',
    bcc: '',
    subject: hasCustomer ? `${label}${doc.number ? ` ${doc.number}` : ''}` : '',
    message: hasCustomer ? `Dear ${doc.customer.contact_person.trim() || doc.customer.company_name.trim() || 'Customer'},\n\nPlease find the attached ${label.toLowerCase()}${doc.number ? ` ${doc.number}` : ''}.\n\nKind regards` : '',
  };
}

export function companySignatureText(company: EmailCompany): string {
  return [company.name, company.address, company.trn ? `TRN: ${company.trn}` : '', company.email]
    .filter(Boolean)
    .join('\n');
}

/** Adds the same company details to webmail's editable body and to the portable email file. */
export function emailMessageWithSignature(message: string, company?: EmailCompany): string {
  if (!company) return message;
  const body = message.trimEnd();
  const signature = companySignatureText(company);
  return signature ? `${body}${body ? '\n\n' : ''}${signature}` : body;
}

/** Never reads cached preview bytes. Each compose session owns a fresh immutable snapshot. */
export async function prepareEmailAttachment(doc: DocumentRecord, settings: Settings): Promise<EmailAttachment> {
  const snapshot = structuredClone(doc);
  const pdfSettings = structuredClone(settings);
  return { bytes: await buildPdf(snapshot, pdfSettings), filename: pdfFileName(snapshot) };
}

export function bytesToEmailBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function foldedBase64(bytes: Uint8Array): string {
  return bytesToEmailBase64(bytes).match(/.{1,76}/g)?.join('\r\n') ?? '';
}
function header(value: string): string {
  if (/[\r\n]/.test(value)) throw new Error('Email header fields cannot contain line breaks.');
  return `=?UTF-8?B?${bytesToEmailBase64(new TextEncoder().encode(value))}?=`;
}
export function parseEmailAddressList(value: string, label: string): string[] {
  if (/[\r\n]/.test(value)) throw new Error(`${label} cannot contain line breaks.`);
  const addresses = value.split(/[;,]/).map(address => address.trim()).filter(Boolean);
  for (const address of addresses) {
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) {
      throw new Error(`Enter valid ${label.toLowerCase()} addresses separated by commas.`);
    }
  }
  return addresses;
}
function addressList(value: string, label: string): string {
  return parseEmailAddressList(value, label).join(', ');
}
function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function absoluteLogoUrl(value: string): string {
  if (typeof window !== 'undefined' && value.startsWith('/')) return new URL(value, window.location.origin).toString();
  return value;
}
export function createEmailHtml(message: string, company?: EmailCompany): string {
  const body = escapeHtml(message.trimEnd()).replace(/\n/g, '<br>');
  if (!company) return `<div style="font-family:Arial,sans-serif;white-space:normal">${body}</div>`;
  const details = [company.address, company.trn ? `TRN: ${company.trn}` : '', company.email]
    .filter(Boolean)
    .map(line => `<div>${escapeHtml(line)}</div>`)
    .join('');
  return `<div style="font-family:Arial,sans-serif">${body}<br><br><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:top;padding-right:12px"><img src="${escapeHtml(absoluteLogoUrl(company.logoUrl))}" width="72" alt="${escapeHtml(company.name)}" style="display:block;width:72px;height:auto;max-height:72px;object-fit:contain"></td><td style="vertical-align:top"><strong>${escapeHtml(company.name)}</strong>${details}</td></tr></table></div>`;
}

/** Portable unsent email file: exact PDF bytes, editable recipients, and branded text/HTML signatures. */
export function createEmailFile(fields: EmailFields, attachment: EmailAttachment, company?: EmailCompany): string {
  const to = addressList(fields.to, 'Recipient');
  const cc = addressList(fields.cc, 'CC');
  const bcc = addressList(fields.bcc, 'BCC');
  const boundary = `ain_${crypto.randomUUID()}`;
  const alternativeBoundary = `ain_alt_${crypto.randomUUID()}`;
  return [
    'X-Unsent: 1',
    ...(to ? [`To: ${to}`] : []),
    ...(cc ? [`Cc: ${cc}`] : []),
    ...(bcc ? [`Bcc: ${bcc}`] : []),
    `Subject: ${header(fields.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '', `--${boundary}`,
    `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
    '', `--${alternativeBoundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64', '',
    foldedBase64(new TextEncoder().encode(emailMessageWithSignature(fields.message, company))),
    `--${alternativeBoundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64', '',
    foldedBase64(new TextEncoder().encode(createEmailHtml(fields.message, company))),
    `--${alternativeBoundary}--`,
    `--${boundary}`,
    'Content-Type: application/pdf',
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${attachment.filename.replace(/[^\x20-\x7E]|["\\\r\n]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
    '', foldedBase64(attachment.bytes), `--${boundary}--`, '',
  ].join('\r\n');
}

export function downloadEmailFile(fields: EmailFields, attachment: EmailAttachment, company?: EmailCompany) {
  const blob = new Blob([createEmailFile(fields, attachment, company)], { type: 'message/rfc822' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = attachment.filename.replace(/\.pdf$/i, '.eml');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
