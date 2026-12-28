import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { hostingerMailboxForDocument } from './email-compose';
import { buildHostingerMessage } from './hostinger-email';

const GATEWAY_URL = 'https://connector-gateway.lovable.dev/udc_hostinger_mail';
const DOC_TYPES = ['quotation', 'delivery_note', 'tax_invoice'] as const;
const Fields = z.object({
  to: z.string().max(2000),
  cc: z.string().max(4000),
  bcc: z.string().max(4000),
  subject: z.string().max(1000),
  message: z.string().max(30000),
});
const Company = z.object({
  name: z.string().max(300),
  address: z.string().max(2000),
  trn: z.string().max(100),
  email: z.string().max(300),
  logoUrl: z.string().max(2000),
});
const SendInput = z.object({
  documentType: z.enum(DOC_TYPES),
  fields: Fields,
  company: Company,
  pdfFilename: z.string().min(1).max(300),
  pdfBase64: z.string().min(16).max(14_000_000),
  logoBase64: z.string().min(16).max(3_000_000),
  logoContentType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
});
const Account = z.object({
  data: z.object({
    mailboxes: z.array(z.object({ resourceId: z.string(), address: z.string().email() })),
  }),
});

type Mailbox = z.infer<typeof Account>['data']['mailboxes'][number];
type HostingerResult = { ok: true; mailboxes: string[] } | { ok: false; error: string };
type SendResult = { ok: true; mailbox: string } | { ok: false; error: string };

async function hostingerRequest(path: string, init?: RequestInit): Promise<string> {
  const lovableKey = process.env['LOVABLE_API_KEY'];
  const connectionKey = process.env['UDC_HOSTINGER_MAIL_API_KEY'];
  if (!lovableKey || !connectionKey) throw new Error('Hostinger is not connected. Ask the owner to check the Hostinger Mail connection.');
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    ...init,
    redirect: 'manual',
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      'X-Connection-Api-Key': connectionKey,
      'Content-Type': 'application/json',
    },
  });
  const body = await response.text();
  if (!response.ok) {
    console.error(`Hostinger request failed [${response.status}]: ${body}`);
    throw new Error(`Hostinger request failed (${response.status}): ${body || response.statusText}`.slice(0, 1200));
  }
  return body;
}

async function availableMailboxes(): Promise<Mailbox[]> {
  const body = await hostingerRequest('/api/v1/me');
  return Account.parse(JSON.parse(body)).data.mailboxes;
}

export const listHostingerMailboxes = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<HostingerResult> => {
    const { data: approved, error: accessError } = await context.supabase.rpc('is_approved_member', { _user_id: context.userId });
    if (accessError || approved !== true) return { ok: false, error: 'Only approved members can use company email.' };
    try {
      const mailboxes = await availableMailboxes();
      return { ok: true, mailboxes: mailboxes.map(mailbox => mailbox.address.toLowerCase()) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not check the Hostinger connection.' };
    }
  });

export const sendHostingerEmail = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SendInput.parse(input))
  .handler(async ({ data, context }): Promise<SendResult> => {
    const { data: approved, error: accessError } = await context.supabase.rpc('is_approved_member', { _user_id: context.userId });
    if (accessError || approved !== true) return { ok: false, error: 'Only approved members can send company email.' };
    try {
      const expectedAddress = hostingerMailboxForDocument(data.documentType);
      const mailbox = (await availableMailboxes()).find(item => item.address.toLowerCase() === expectedAddress);
      if (!mailbox) return { ok: false, error: `The Hostinger API token cannot access ${expectedAddress}. Reconnect with a token that includes both company mailboxes.` };
      const payload = buildHostingerMessage(data);
      await hostingerRequest(`/api/v1/mailboxes/${encodeURIComponent(mailbox.resourceId)}/send`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return { ok: true, mailbox: mailbox.address };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Hostinger could not send the email.' };
    }
  });
