import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { LogIn, LogOut } from 'lucide-react';
import { LovableMark } from '@lovable.dev/cloud-auth-js/react';
import { supabase } from '@/integrations/supabase/client';
import { lovable } from '@/integrations/lovable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { myWorkspaceAccess, type WorkspaceAccess } from '@/lib/workspace-access';

type AccountState = {
  user: User | null; loading: boolean; openSignIn: () => void;
  access: WorkspaceAccess | null; accessLoading: boolean; accessError: Error | null; refreshAccess: () => void;
};
const AccountContext = createContext<AccountState>({ user: null, loading: true, openSignIn: () => {}, access: null, accessLoading: false, accessError: null, refreshAccess: () => {} });
export const useAccount = () => useContext(AccountContext);
export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();
  const navigate = useNavigate();
  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => { if (mounted) { setUser(data.user); setLoading(false); } });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!['SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED'].includes(event)) return;
      setUser(session?.user ?? null); setLoading(false);
      qc.removeQueries({ queryKey: ['document'] });
      qc.removeQueries({ queryKey: ['cloud-history'] });
      qc.removeQueries({ queryKey: ['next-cloud-number'] });
      qc.removeQueries({ queryKey: ['workspace-members'] });
      qc.removeQueries({ queryKey: ['profit-loss-records'] });
      void qc.invalidateQueries({ queryKey: ['workspace-access'] });
      void qc.invalidateQueries({ queryKey: ['documents'] });
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, [qc]);
  const access = useQuery({ queryKey: ['workspace-access', user?.id], queryFn: myWorkspaceAccess, enabled: !!user, refetchOnWindowFocus: true });
  const value: AccountState = {
    user, loading,
    openSignIn: () => { void navigate({ to: '/login', search: { mode: 'signin' } }); },
    access: user ? access.data ?? null : null,
    accessLoading: !!user && access.isLoading,
    accessError: access.error,
    refreshAccess: () => { void access.refetch(); },
  };
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
export function useSignOut() {
  const qc = useQueryClient(); const navigate = useNavigate();
  return async () => {
    await qc.cancelQueries();
    const { error } = await supabase.auth.signOut();
    if (error) { toast.error(error.message); return; }
    qc.clear();
    void navigate({ to: '/login', search: { mode: 'signin' }, replace: true });
  };
}
export function AccountControls() {
  const { user, openSignIn, loading } = useAccount();
  const signOut = useSignOut();
  return <div className="ml-auto shrink-0">{user ? <Button variant="ghost" size="sm" title={user.email} onClick={signOut}><LogOut className="h-4 w-4" /> Sign out</Button> : <Button variant="outline" size="sm" disabled={loading} onClick={openSignIn}><LogIn className="h-4 w-4" /> Sign in</Button>}</div>;
}
export function AccountForm({ recovery = false, allowSignup = true, returnPath = '/' }: { recovery?: boolean; allowSignup?: boolean; returnPath?: string }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset' | 'recover'>(recovery ? 'recover' : 'signin');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setMessage('');
    try {
      const result = mode === 'signin' ? await supabase.auth.signInWithPassword({ email, password })
        : mode === 'signup' ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/login` } })
        : mode === 'reset' ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/login?mode=recover` })
        : await supabase.auth.updateUser({ password });
      if (result.error) throw result.error;
      if (mode === 'signup') setMessage('Check your email to confirm your account. After that, the owner will review your access request.');
      else if (mode === 'reset') setMessage('Check your email for a password reset link.');
      else if (mode === 'recover') { setMessage('Password updated.'); setMode('signin'); }
      else { toast.success('Signed in.'); }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign-in failed. Please try again.'); }
    finally { setBusy(false); }
  }
  async function social(provider: 'google' | 'lovable') {
    setBusy(true);
    try { const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: `${window.location.origin}${returnPath}` }); if (result.error) setMessage(result.error.message); }
    catch { setMessage('Could not sign in. Please try again.'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    {mode !== 'recover' && mode !== 'reset' && <div className="grid gap-2"><Button variant="outline" className="google-signin" disabled={busy} onClick={() => social('google')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>Continue with Google</Button><Button variant="outline" disabled={busy} onClick={() => social('lovable')}><LovableMark />Continue with Lovable</Button>
      <div className="flex items-center gap-3 py-1 text-xs uppercase tracking-wider text-muted-foreground"><span className="h-px flex-1 bg-border" />or use email<span className="h-px flex-1 bg-border" /></div></div>}
    <form onSubmit={submit} className="space-y-3">
      {mode !== 'recover' && <label className="block space-y-1 text-sm font-medium">Email<Input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>}
      {mode !== 'reset' && <label className="block space-y-1 text-sm font-medium">{mode === 'recover' ? 'New password' : 'Password'}<Input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={8} required value={password} onChange={e => setPassword(e.target.value)} /></label>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Update password'}</Button>
    </form>
    {message && <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">{message}</p>}
    {mode !== 'recover' && <div className="flex flex-wrap justify-between gap-2">{allowSignup ? <Button variant="link" size="sm" className="px-0" onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>{mode === 'signup' ? 'Already have an account? Sign in' : 'New here? Request access'}</Button> : <span />}<Button variant="link" size="sm" className="px-0" onClick={() => setMode(mode === 'reset' ? 'signin' : 'reset')}>{mode === 'reset' ? 'Back to sign in' : 'Forgot password?'}</Button></div>}
  </div>;
}
