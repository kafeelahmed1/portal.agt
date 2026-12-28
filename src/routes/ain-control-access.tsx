import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Check, X, Ban, RotateCcw, ShieldCheck, FolderOpen, Settings } from 'lucide-react';
import { AccountForm, useAccount, useSignOut } from '@/components/app/AccountControls';
import { AuthShell, Splash } from '@/components/app/AccessGate';
import { PageHeader } from '@/components/app/PageHeader';
import { DocumentHistory } from '@/components/app/DocumentHistory';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ownerListMembers, ownerSetMemberStatus, type MemberStatus, type WorkspaceMember } from '@/lib/workspace-access';
import { formatDate } from '@/lib/calc';

// Discreet owner sign-in. Visiting this page grants nothing: every owner action is checked by the database.
export const Route = createFileRoute('/ain-control-access')({
  ssr: false,
  head: () => ({ meta: [{ title: 'Account access — AIN Documents Studio' }, { name: 'description', content: 'Account access.' }, { name: 'robots', content: 'noindex, nofollow' }, { property: 'og:title', content: 'Account access — AIN Documents Studio' }, { property: 'og:description', content: 'Account access.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: OwnerAccessPage,
});

function OwnerAccessPage() {
  const { user, loading, access, accessLoading } = useAccount();
  const signOut = useSignOut();
  if (loading || accessLoading) return <Splash />;
  if (!user) return <AuthShell><div className="mb-5"><h1 className="text-xl font-semibold text-foreground">Control access</h1><p className="mt-1 text-sm text-muted-foreground">Sign in with the owner account.</p></div><AccountForm allowSignup={false} returnPath="/ain-control-access" /></AuthShell>;
  if (!access?.isOwner) {
    const inner = <div className="space-y-4 text-center"><h1 className="text-xl font-semibold text-foreground">No access</h1><p className="text-sm text-muted-foreground">This account cannot open this page.</p><div className="flex justify-center gap-2">{access?.status === 'approved' && <Button asChild variant="outline"><Link to="/">Go to dashboard</Link></Button>}<Button variant="ghost" onClick={signOut}>Sign out</Button></div></div>;
    return access?.status === 'approved' ? <div className="mx-auto max-w-md px-4 py-12">{inner}</div> : <AuthShell>{inner}</AuthShell>;
  }
  return <OwnerPanel />;
}

const STATUS_STYLE: Record<MemberStatus, string> = {
  pending: 'bg-brand/25 text-brand-foreground',
  approved: 'bg-success/15 text-success',
  rejected: 'bg-destructive/10 text-destructive',
  revoked: 'bg-muted text-muted-foreground',
};

function OwnerPanel() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const members = useQuery({ queryKey: ['workspace-members'], queryFn: ownerListMembers, refetchOnWindowFocus: true });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: Exclude<MemberStatus, 'pending'> }) => ownerSetMemberStatus(id, status),
    onSuccess: (_d, v) => { toast.success(v.status === 'approved' ? 'Member approved.' : v.status === 'rejected' ? 'Request rejected.' : 'Access revoked.'); void qc.invalidateQueries({ queryKey: ['workspace-members'] }); },
    onError: e => toast.error(e instanceof Error ? e.message : 'Could not update member.'),
  });
  const all = members.data ?? [];
  const pending = all.filter(m => m.status === 'pending');
  const rows = tab === 'pending' ? pending : all;
  const act = (m: WorkspaceMember, status: Exclude<MemberStatus, 'pending'>) => update.mutate({ id: m.user_id, status });
  const busy = (m: WorkspaceMember) => update.isPending && update.variables?.id === m.user_id;

  return <div className="mx-auto max-w-7xl space-y-6 px-3 py-6 sm:px-6">
    <PageHeader eyebrow="Owner" title="Owner control panel" description="Approve team members and oversee shared company documents." actions={<><Button asChild variant="outline" size="sm"><Link to="/documents"><FolderOpen className="h-4 w-4" /> All documents</Link></Button><Button asChild variant="outline" size="sm"><Link to="/settings"><Settings className="h-4 w-4" /> Company settings</Link></Button></>} />
    <div className="grid gap-3 sm:grid-cols-3">
      {[['Pending requests', pending.length], ['Approved members', all.filter(m => m.status === 'approved' && !m.is_owner).length], ['Rejected / revoked', all.filter(m => m.status === 'rejected' || m.status === 'revoked').length]].map(([label, n]) => <div key={label} className="rounded-xl border bg-card p-4 shadow-card"><p className="text-sm text-muted-foreground">{label}</p><p className="tabular mt-1 text-3xl font-semibold text-foreground">{n}</p></div>)}
    </div>
    <section className="overflow-hidden rounded-xl border bg-card shadow-card" aria-label="Members">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-surface/70 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary"><span className="bg-brand-gradient h-4 w-1 rounded-full" aria-hidden />Members</h2>
        <Tabs value={tab} onValueChange={v => setTab(v as typeof tab)}><TabsList><TabsTrigger value="pending">Pending ({pending.length})</TabsTrigger><TabsTrigger value="all">All members</TabsTrigger></TabsList></Tabs>
      </div>
      {members.isError ? <p role="alert" className="p-4 text-sm text-destructive">{members.error.message}</p> : members.isLoading ? <p className="p-6 text-sm text-muted-foreground">Loading members…</p> :
      <Table><TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Status</TableHead><TableHead>Requested</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>
        {rows.map(m => <TableRow key={m.user_id}>
          <TableCell className="font-medium">{m.email || '—'}</TableCell>
          <TableCell>{m.is_owner ? <Badge className="gap-1"><ShieldCheck className="h-3 w-3" />Owner</Badge> : <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[m.status]}`}>{m.status}</span>}</TableCell>
          <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(m.requested_at.slice(0, 10))}</TableCell>
          <TableCell className="text-right">{!m.is_owner && <div className="flex justify-end gap-1">
            {m.status !== 'approved' && <Button size="sm" disabled={busy(m)} onClick={() => act(m, 'approved')}>{m.status === 'pending' ? <Check className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}{m.status === 'pending' ? 'Approve' : 'Restore'}</Button>}
            {m.status === 'pending' && <Button size="sm" variant="outline" disabled={busy(m)} onClick={() => act(m, 'rejected')}><X className="h-4 w-4" />Reject</Button>}
            {m.status === 'approved' && <Button size="sm" variant="outline" disabled={busy(m)} onClick={() => { if (window.confirm(`Revoke access for ${m.email}?`)) act(m, 'revoked'); }}><Ban className="h-4 w-4" />Revoke</Button>}
          </div>}</TableCell>
        </TableRow>)}
        {!rows.length && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">{tab === 'pending' ? 'No pending requests.' : 'No members yet.'}</TableCell></TableRow>}
      </TableBody></Table>}
    </section>
    <DocumentHistory />
  </div>;
}
