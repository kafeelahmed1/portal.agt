import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Copy, Download, ExternalLink, FileCheck2, Loader2, Mail, Paperclip, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field } from './fields';
import { downloadBytes } from '@/lib/pdf';
import {
  bytesToEmailBase64,
  downloadEmailFile,
  emailCompanyForDocument,
  emailMessageWithSignature,
  EMPTY_EMAIL_FIELDS,
  initialEmailFields,
  prepareEmailAttachment,
  type EmailAttachment,
  type EmailFields,
} from '@/lib/email-compose';
import { listHostingerMailboxes, sendHostingerEmail } from '@/lib/hostinger-email.functions';
import type { DocumentRecord, Settings } from '@/lib/types';
import logoAsset from '@/assets/ain-logo.png.asset.json';

export function EmailComposeDialog({ doc, settings, compact = false }: { doc: DocumentRecord; settings: Settings | undefined; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<'gmail' | 'hostinger' | null>(null);
  const [fields, setFields] = useState<EmailFields>(EMPTY_EMAIL_FIELDS);
  const [attachment, setAttachment] = useState<EmailAttachment | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hostingerChecking, setHostingerChecking] = useState(false);
  const [hostingerReady, setHostingerReady] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sentMailbox, setSentMailbox] = useState('');
  const generation = useRef(0);
  const providerGeneration = useRef(0);
  const checkMailboxes = useServerFn(listHostingerMailboxes);
  const sendWithHostinger = useServerFn(sendHostingerEmail);
  const company = settings ? emailCompanyForDocument(doc, settings, logoAsset.url) : undefined;
  const hasRecipient = Boolean(fields.to.trim() || fields.cc.trim() || fields.bcc.trim());
  useEffect(() => () => { generation.current += 1; providerGeneration.current += 1; }, []);

  async function prepare() {
    if (!settings) return;
    const current = ++generation.current;
    setAttachment(null); setError(''); setBusy(true);
    try {
      const fresh = await prepareEmailAttachment(doc, settings);
      if (generation.current === current) setAttachment(fresh);
    } catch (e) {
      if (generation.current === current) {
        const message = e instanceof Error ? e.message : 'Could not prepare the PDF.';
        setError(message); toast.error(message);
      }
    } finally { if (generation.current === current) setBusy(false); }
  }
  function show() {
    providerGeneration.current += 1;
    setProvider(null); setFields(initialEmailFields(doc)); setOpen(true);
    setHostingerReady(false); setHostingerChecking(false); setSendError(''); setSentMailbox(''); setSendBusy(false);
    void prepare();
  }
  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      generation.current += 1; providerGeneration.current += 1;
      setAttachment(null); setBusy(false); setHostingerChecking(false); setSendBusy(false);
    }
  }
  function selectProvider(next: 'gmail' | 'hostinger') {
    const current = ++providerGeneration.current;
    setProvider(next); setSendError(''); setSentMailbox('');
    if (next === 'gmail') {
      setHostingerReady(false); setHostingerChecking(false);
      return;
    }
    setHostingerReady(false); setHostingerChecking(true);
    void checkMailboxes().then(result => {
      if (providerGeneration.current !== current) return;
      if (!result.ok) throw new Error(result.error);
      const expected = company?.email.toLowerCase();
      if (!expected || !result.mailboxes.includes(expected)) throw new Error(`The Hostinger connection cannot access ${company?.email}.`);
      setHostingerReady(true);
    }).catch(e => {
      if (providerGeneration.current === current) setSendError(e instanceof Error ? e.message : 'Could not check Hostinger.');
    }).finally(() => {
      if (providerGeneration.current === current) setHostingerChecking(false);
    });
  }
  function updateFields(patch: Partial<EmailFields>) {
    setFields(current => ({ ...current, ...patch }));
    setSentMailbox(''); setSendError('');
  }
  function openWebmail() {
    if (!attachment || !provider) return;
    try {
      // Open during the click, never after async generation: avoids blocked tabs.
      const url = provider === 'gmail'
        ? `https://mail.google.com/mail/?view=cm&fs=1&${new URLSearchParams({ to: fields.to, cc: fields.cc, bcc: fields.bcc, su: fields.subject, body: emailMessageWithSignature(fields.message, company) })}`
        : 'https://mail.hostinger.com/';
      const tab = window.open(url, '_blank');
      if (!tab) throw new Error('Allow pop-ups to open your email provider.');
      tab.opener = null;
      downloadBytes(attachment.bytes, attachment.filename);
      toast.message('PDF downloaded. Attach it in webmail before sending. No email has been sent.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not open webmail.'); }
  }
  async function sendDirect() {
    if (!attachment || !company || !hostingerReady || sendBusy) return;
    setSendBusy(true); setSendError('');
    try {
      const logoResponse = await fetch(company.logoUrl);
      if (!logoResponse.ok) throw new Error('Could not load the company logo for the email signature.');
      const logoBytes = new Uint8Array(await logoResponse.arrayBuffer());
      const contentType = logoResponse.headers.get('content-type')?.split(';')[0];
      const logoContentType = contentType === 'image/jpeg' || contentType === 'image/webp' ? contentType : 'image/png';
      const result = await sendWithHostinger({ data: {
        documentType: doc.type,
        fields,
        company,
        pdfFilename: attachment.filename,
        pdfBase64: bytesToEmailBase64(attachment.bytes),
        logoBase64: bytesToEmailBase64(logoBytes),
        logoContentType,
      } });
      if (!result.ok) throw new Error(result.error);
      setSentMailbox(result.mailbox);
      toast.success(`Hostinger accepted the email from ${result.mailbox} for delivery.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not send the email.';
      setSendError(message); toast.error(message);
    } finally { setSendBusy(false); }
  }
  return <>
    <Button variant="outline" size="sm" disabled={!settings} onClick={show} className={compact ? 'h-8' : undefined}>
      <Mail className="h-4 w-4" /> Send Email
    </Button>
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send Email</DialogTitle>
          <DialogDescription>{doc.number || 'Current document'} · Review before sending</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2" aria-label="Email provider">
          <Button variant={provider === 'gmail' ? 'default' : 'outline'} onClick={() => selectProvider('gmail')} aria-pressed={provider === 'gmail'}><Mail className="h-4 w-4" /> Gmail</Button>
          <Button className="h-auto min-h-9 whitespace-normal" variant={provider === 'hostinger' ? 'default' : 'outline'} onClick={() => selectProvider('hostinger')} aria-pressed={provider === 'hostinger'}><Mail className="h-4 w-4 shrink-0" /> Hostinger Business Email</Button>
        </div>
        <div role="status" className="flex min-h-12 items-center gap-2 rounded-md border bg-muted p-3 text-sm">
          {busy ? <><Loader2 className="h-4 w-4 shrink-0 animate-spin" /> Preparing current PDF…</> : attachment ? <><FileCheck2 className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0 break-words">{attachment.filename} · {(attachment.bytes.length / 1024).toFixed(1)} KB</span></> : <span className="text-destructive">{error || 'PDF unavailable'}</span>}
        </div>
        {error && <Button variant="outline" onClick={() => void prepare()}>Retry PDF</Button>}
        {provider && <>
          <p className="rounded-md border border-border bg-muted p-3 text-sm text-muted-foreground">
            {provider === 'gmail'
              ? 'Automatic Gmail draft attachments need the Gmail connection setup, which was skipped. For now, opening Gmail downloads this PDF; attach it manually.'
              : `Direct sending uses ${company?.email}. Nothing is sent until you click Send now. Hostinger webmail remains available as a manual alternative.`}
          </p>
          {provider === 'hostinger' && hostingerChecking && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking {company?.email}…</p>}
          {provider === 'hostinger' && hostingerReady && !sentMailbox && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-primary" /> {company?.email} is ready to send.</p>}
          <Field label="Recipient" htmlFor="email-to"><Input id="email-to" type="email" multiple value={fields.to} onChange={e => updateFields({ to: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="CC (separate multiple emails with commas)" htmlFor="email-cc"><Input id="email-cc" type="email" multiple placeholder="first@example.com, second@example.com" value={fields.cc} onChange={e => updateFields({ cc: e.target.value })} /></Field>
            <Field label="BCC (separate multiple emails with commas)" htmlFor="email-bcc"><Input id="email-bcc" type="email" multiple placeholder="private@example.com" value={fields.bcc} onChange={e => updateFields({ bcc: e.target.value })} /></Field>
          </div>
          <Field label="Subject" htmlFor="email-subject"><Input id="email-subject" value={fields.subject} onChange={e => updateFields({ subject: e.target.value })} /></Field>
          <Field label="Message" htmlFor="email-message"><Textarea id="email-message" rows={4} value={fields.message} onChange={e => updateFields({ message: e.target.value })} /></Field>
          {company && <div className="rounded-md border bg-card p-3" aria-label="Company email signature">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Company signature included</p>
            <div className="flex items-start gap-3">
              <img src={company.logoUrl} alt={`${company.name} logo`} className="h-14 w-14 shrink-0 object-contain" />
              <div className="min-w-0 text-sm">
                <p className="font-semibold">{company.name}</p>
                {company.address && <p className="text-muted-foreground">{company.address}</p>}
                {company.trn && <p className="text-muted-foreground">TRN: {company.trn}</p>}
                <p className="break-words text-muted-foreground">{company.email}</p>
              </div>
            </div>
          </div>}
          {sentMailbox && <p role="status" className="rounded-md border bg-muted p-3 text-sm">Hostinger accepted the email from <strong>{sentMailbox}</strong> for delivery. Delivery failures after acceptance are not reported to this app.</p>}
          {sendError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{sendError}</p>}
          <div className="flex flex-wrap gap-2">
            {provider === 'hostinger' && <Button disabled={!attachment || busy || sendBusy || hostingerChecking || !hostingerReady || !hasRecipient || Boolean(sentMailbox)} onClick={() => void sendDirect()}>
              {sendBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {sendBusy ? 'Sending…' : sentMailbox ? 'Email accepted' : 'Send now'}
            </Button>}
            <Button variant="outline" disabled={!attachment || busy || sendBusy} onClick={openWebmail}><ExternalLink className="h-4 w-4" />Open {provider === 'gmail' ? 'Gmail' : 'Hostinger'}</Button>
            <Button variant="outline" disabled={!attachment || busy || sendBusy} onClick={() => {
              if (!attachment) return;
              try { downloadEmailFile(fields, attachment, company); toast.message('Unsent email file downloaded with the PDF and branded signature attached. Open it in a compatible mail app; no webmail draft was created.'); }
              catch (e) { toast.error(e instanceof Error ? e.message : 'Could not prepare email file.'); }
            }}><Paperclip className="h-4 w-4" /> Download email file</Button>
            <Button variant="ghost" disabled={!attachment || busy || sendBusy} onClick={() => { if (attachment) downloadBytes(attachment.bytes, attachment.filename); }}><Download className="h-4 w-4" />PDF</Button>
            <Button variant="ghost" onClick={async () => {
              try { await navigator.clipboard.writeText(`To: ${fields.to}\nCC: ${fields.cc}\nBCC: ${fields.bcc}\nSubject: ${fields.subject}\n\n${emailMessageWithSignature(fields.message, company)}`); toast.success('Email fields and company signature copied.'); }
              catch { toast.error('Could not copy. Select and copy the fields manually.'); }
            }}><Copy className="h-4 w-4" />Copy fields</Button>
          </div>
          <p className="text-xs text-muted-foreground">The email file includes the exact PDF and an HTML company signature with your logo. Direct Hostinger sending attaches both automatically; webmail still requires manual attachment.</p>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
