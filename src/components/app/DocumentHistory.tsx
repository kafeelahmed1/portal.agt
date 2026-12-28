import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, CloudUpload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DocumentActions } from './DocumentActions';
import { useAccount } from './AccountControls';
import { cloudHistory, publicDocumentHistory } from '@/lib/cloud-documents';
import { listLocalDocuments, migrateLocalDocuments } from '@/lib/store';
import { filterHistory } from '@/lib/document-history';
import { formatDate, formatMoney } from '@/lib/calc';

export function DocumentHistory() {
  const account = useAccount(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['cloud-history', account.user?.id], queryFn: cloudHistory, enabled: !!account.user, refetchInterval: 60000, refetchOnWindowFocus: true });
  const publicQuery = useQuery({ queryKey: ['public-document-history'], queryFn: publicDocumentHistory, enabled: !account.loading && !account.user, refetchOnWindowFocus: true });
  const local = useQuery({ queryKey: ['local-document-history'], queryFn: listLocalDocuments });
  const [type, setType] = useState<'tax_invoice' | 'delivery_note'>('tax_invoice');
  const [search, setSearch] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [order, setOrder] = useState('newest'); const [copying, setCopying] = useState(false);
  const rows = useMemo(() => filterHistory(q.data ?? [], { type, search, from, to, order }), [q.data, type, search, from, to, order]);
  const publicRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (publicQuery.data ?? []).filter(d => d.document_type === type && (!query || [d.serial_number, d.document_date, formatDate(d.document_date)].some(v => v.toLowerCase().includes(query))) && (!from || d.document_date >= from) && (!to || d.document_date <= to)).sort((a,b) => (order === 'oldest' ? 1 : -1) * (a.document_date.localeCompare(b.document_date) || a.serial_number.localeCompare(b.serial_number)));
  }, [publicQuery.data, type, search, from, to, order]);
  const activeQuery = account.user ? q : publicQuery;
  const hasLocal = local.data?.some(d => d.type !== 'quotation');
  return <section className="space-y-4" aria-label="Document History">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-primary">Document History</h2><div className="flex gap-2">{hasLocal && <Button size="sm" variant="outline" disabled={copying} onClick={async () => { if (!account.user) { account.openSignIn(); return; } setCopying(true); try { const n = await migrateLocalDocuments(); toast.success(n ? `${n} local documents copied. Original local data was kept.` : 'Local documents are already copied.'); await qc.invalidateQueries({ queryKey: ['cloud-history'] }); await qc.invalidateQueries({ queryKey: ['documents'] }); await qc.invalidateQueries({ queryKey: ['next-cloud-number'] }); } catch (e) { toast.error(e instanceof Error ? e.message : 'Copy failed. Your local data is unchanged.'); } finally { setCopying(false); } }}><CloudUpload className="h-4 w-4" />{copying ? 'Copying…' : 'Copy local documents'}</Button>}<Button variant="ghost" size="icon" title="Refresh history" aria-label="Refresh history" disabled={account.loading || activeQuery.isFetching} onClick={() => activeQuery.refetch()}><RefreshCw className="h-4 w-4" /></Button></div></div>
    <Tabs value={type} onValueChange={v => setType(v as typeof type)}><TabsList><TabsTrigger value="tax_invoice">All Invoices</TabsTrigger><TabsTrigger value="delivery_note">All Delivery Notes</TabsTrigger></TabsList></Tabs>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><Input aria-label="Search document history" placeholder={account.user ? "Serial, customer or date" : "Serial or date"} value={search} onChange={e => setSearch(e.target.value)} /><Input type="date" aria-label="History from date" value={from} onChange={e => setFrom(e.target.value)} /><Input type="date" aria-label="History to date" value={to} onChange={e => setTo(e.target.value)} /><select aria-label="History sort order" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={order} onChange={e => setOrder(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></div>
    {!account.user ? <div className="space-y-3">
      {account.loading || publicQuery.isLoading ? <p className="py-6 text-sm text-muted-foreground">Loading documents…</p> : publicQuery.isError ? <p role="alert" className="text-sm text-destructive">{publicQuery.error.message}<Button variant="link" onClick={() => publicQuery.refetch()}>Try again</Button></p> : <div className="overflow-hidden rounded-lg border bg-card shadow-card"><Table><TableHeader><TableRow><TableHead>Serial Number</TableHead><TableHead>Date</TableHead></TableRow></TableHeader><TableBody>{publicRows.map(d => <TableRow key={`${d.document_type}-${d.serial_number}`}><TableCell className="font-mono text-xs">{d.serial_number}</TableCell><TableCell className="whitespace-nowrap">{formatDate(d.document_date)}</TableCell></TableRow>)}{!publicRows.length && <TableRow><TableCell colSpan={2} className="py-8 text-center text-muted-foreground">No matching documents.</TableCell></TableRow>}</TableBody></Table></div>}
      <Button variant="outline" size="sm" onClick={account.openSignIn}>Sign in for full documents</Button>
    </div> : q.isError ? <p role="alert" className="text-sm text-destructive">{q.error.message} <Button variant="link" onClick={() => q.refetch()}>Try again</Button></p> : q.isLoading ? <p className="py-6 text-sm text-muted-foreground">Loading documents…</p> : <div className="overflow-hidden rounded-lg border bg-card shadow-card"><Table><TableHeader><TableRow><TableHead>Serial Number</TableHead><TableHead>Customer Name</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Total (AED)</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{rows.map(d => <TableRow key={d.id}><TableCell className="whitespace-nowrap font-mono text-xs">{d.number}</TableCell><TableCell>{d.customer.company_name}</TableCell><TableCell className="whitespace-nowrap">{formatDate(d.date)}</TableCell><TableCell className="text-right tabular">{d.type === 'delivery_note' ? '—' : formatMoney(d.totals.total)}</TableCell><TableCell><DocumentActions doc={d} /></TableCell></TableRow>)}{!rows.length && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No matching documents.</TableCell></TableRow>}</TableBody></Table></div>}
  </section>;
}
