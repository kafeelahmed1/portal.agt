import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DocumentActions } from './DocumentActions';
import { listLocalDocuments } from '@/lib/store';
import { filterHistory } from '@/lib/document-history';
import { formatDate, formatMoney } from '@/lib/calc';

export function DocumentHistory() {
  const local = useQuery({ queryKey: ['local-document-history'], queryFn: listLocalDocuments });
  const [type, setType] = useState<'tax_invoice' | 'delivery_note'>('tax_invoice');
  const [search, setSearch] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [order, setOrder] = useState('newest');
  const rows = useMemo(() => filterHistory((local.data ?? []).filter(d => d.type !== 'quotation'), { type, search, from, to, order }), [local.data, type, search, from, to, order]);
  return <section className="space-y-4" aria-label="Document History">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-primary">Document History</h2><Button variant="ghost" size="icon" title="Refresh history" aria-label="Refresh history" disabled={local.isFetching} onClick={() => local.refetch()}><RefreshCw className="h-4 w-4" /></Button></div>
    <Tabs value={type} onValueChange={v => setType(v as typeof type)}><TabsList><TabsTrigger value="tax_invoice">All Invoices</TabsTrigger><TabsTrigger value="delivery_note">All Delivery Notes</TabsTrigger></TabsList></Tabs>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><Input aria-label="Search document history" placeholder="Serial, customer or date" value={search} onChange={e => setSearch(e.target.value)} /><Input type="date" aria-label="History from date" value={from} onChange={e => setFrom(e.target.value)} /><Input type="date" aria-label="History to date" value={to} onChange={e => setTo(e.target.value)} /><select aria-label="History sort order" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={order} onChange={e => setOrder(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></div>
    {local.isError ? <p role="alert" className="text-sm text-destructive">{local.error.message}</p> : local.isLoading ? <p className="py-6 text-sm text-muted-foreground">Loading documents…</p> : <div className="overflow-hidden rounded-lg border bg-card shadow-card"><Table><TableHeader><TableRow><TableHead>Serial Number</TableHead><TableHead>Customer Name</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Total (AED)</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{rows.map(d => <TableRow key={d.id}><TableCell className="whitespace-nowrap font-mono text-xs">{d.number}</TableCell><TableCell>{d.customer.company_name}</TableCell><TableCell className="whitespace-nowrap">{formatDate(d.date)}</TableCell><TableCell className="text-right tabular">{d.type === 'delivery_note' ? '—' : formatMoney(d.totals.total)}</TableCell><TableCell><DocumentActions doc={d} /></TableCell></TableRow>)}{!rows.length && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No matching documents.</TableCell></TableRow>}</TableBody></Table></div>}
  </section>;
}
