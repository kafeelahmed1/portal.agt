import { createFileRoute, Navigate } from '@tanstack/react-router';
import { AccountForm, useAccount } from '@/components/app/AccountControls';
import { AccessStatusCard, AuthShell, Splash } from '@/components/app/AccessGate';

export const Route = createFileRoute('/login')({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { mode: 'signin' | 'recover' } => ({ mode: s['mode'] === 'recover' ? 'recover' : 'signin' }),
  head: () => ({ meta: [{ title: 'Sign in — AIN Documents Studio' }, { name: 'description', content: 'Sign in or request access to AIN General Trading LLC documents.' }, { property: 'og:title', content: 'Sign in — AIN Documents Studio' }, { property: 'og:description', content: 'Team access to AIN quotations, delivery notes and tax invoices.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: LoginPage,
});

function LoginPage() {
  const { mode } = Route.useSearch();
  const { user, loading, access, accessLoading } = useAccount();
  if (mode === 'recover') return <AuthShell><Title title="Set a new password" /><AccountForm recovery returnPath="/login" /></AuthShell>;
  if (loading || accessLoading) return <Splash />;
  if (user && access?.status === 'approved') return <Navigate to="/" replace />;
  if (user) return <AuthShell><AccessStatusCard /></AuthShell>;
  return <AuthShell><Title title="Welcome back" body="Sign in to the company documents workspace. New team members can request access; the owner approves each request." /><AccountForm returnPath="/login" /></AuthShell>;
}
function Title({ title, body }: { title: string; body?: string }) {
  return <div className="mb-5"><h1 className="text-xl font-semibold text-foreground">{title}</h1>{body && <p className="mt-1 text-sm text-muted-foreground">{body}</p>}</div>;
}
