import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/login')({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { mode: 'signin' | 'recover' } => ({ mode: s['mode'] === 'recover' ? 'recover' : 'signin' }),
  head: () => ({ meta: [{ title: 'Sign in — AIN Documents Studio' }, { name: 'description', content: 'Sign in or request access to AIN General Trading LLC documents.' }, { property: 'og:title', content: 'Sign in — AIN Documents Studio' }, { property: 'og:description', content: 'Team access to AIN quotations, delivery notes and tax invoices.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  beforeLoad: () => { throw redirect({ to: '/', replace: true }); },
});
