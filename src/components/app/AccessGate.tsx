import type { ReactNode } from 'react';
import { Navigate, Outlet, useRouterState } from '@tanstack/react-router';
import { Clock, ShieldX, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAccount, useSignOut } from './AccountControls';
import type { MemberStatus } from '@/lib/workspace-access';
import logo from '@/assets/ain-logo.png.asset.json';

/** Pages reachable without an approved membership. */
export const OPEN_PATHS = ['/login', '/auth', '/ain-control-access'];

/** Branded full-screen frame for sign-in and status screens (no sidebar). */
export function AuthShell({ children }: { children: ReactNode }) {
  return <div className="bg-hero flex min-h-screen items-center justify-center px-4 py-10">
    <div className="w-full max-w-md">
      <div className="mb-6 flex items-center justify-center gap-3 text-primary-foreground">
        <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl bg-card shadow-card"><img src={logo.url} alt="" className="h-10 w-10 object-contain" /></span>
        <span className="leading-tight"><span className="block text-base font-semibold tracking-wide">AIN GENERAL TRADING LLC</span><span className="block text-[11px] font-medium uppercase tracking-[0.2em] text-brand">Documents Studio</span></span>
      </div>
      <div className="relative overflow-hidden rounded-2xl border bg-card p-6 shadow-lift sm:p-8">
        <div className="bg-brand-gradient absolute inset-x-0 top-0 h-1" aria-hidden />
        {children}
      </div>
    </div>
  </div>;
}

export function Splash() {
  return <div className="flex min-h-screen items-center justify-center bg-surface text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" /></div>;
}

const COPY: Record<Exclude<MemberStatus, 'approved'>, { title: string; body: string }> = {
  pending: { title: 'Waiting for approval', body: 'Your access request has been sent to the owner. You can use the app as soon as it is approved.' },
  rejected: { title: 'Access request declined', body: 'The owner has declined this access request. Contact the owner if you think this is a mistake.' },
  revoked: { title: 'Access removed', body: 'The owner has removed this account’s access to company documents.' },
};

export function AccessStatusCard() {
  const { user, access, accessError, refreshAccess } = useAccount();
  const signOut = useSignOut();
  const status = access?.status ?? 'pending';
  const copy = status === 'approved' ? COPY.pending : COPY[status];
  const Icon = status === 'pending' ? Clock : ShieldX;
  return <div className="space-y-4 text-center">
    <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${status === 'pending' ? 'bg-brand/20 text-brand-foreground' : 'bg-destructive/10 text-destructive'}`}><Icon className="h-6 w-6" /></span>
    <h1 className="text-xl font-semibold text-foreground">{accessError ? 'Could not check your access' : copy.title}</h1>
    <p className="text-sm text-muted-foreground">{accessError ? accessError.message : copy.body}</p>
    {user?.email && <p className="text-xs text-muted-foreground">Signed in as <span className="font-medium text-foreground">{user.email}</span></p>}
    <div className="flex justify-center gap-2">{status === 'pending' && <Button variant="outline" onClick={refreshAccess}>Check again</Button>}<Button variant="ghost" onClick={signOut}>Sign out</Button></div>
  </div>;
}

/** Display gate only — the database enforces who can read or change documents. */
export function AppGate({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: r => r.location.pathname });
  const { user, loading, access, accessLoading } = useAccount();
  const approved = access?.status === 'approved';
  const open = OPEN_PATHS.includes(path);
  if (open && !(user && approved)) return <Outlet />;
  if (loading || accessLoading) return <Splash />;
  if (!user) return <Navigate to="/login" search={{ mode: 'signin' }} replace />;
  if (!approved) return <AuthShell><AccessStatusCard /></AuthShell>;
  return <>{children}</>;
}
