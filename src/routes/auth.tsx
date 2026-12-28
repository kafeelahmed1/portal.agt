import { createFileRoute, redirect } from '@tanstack/react-router';

// Old sign-in address (kept so existing email links keep working).
export const Route = createFileRoute('/auth')({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { mode: 'signin' | 'recover' } => ({ mode: s['mode'] === 'recover' ? 'recover' : 'signin' }),
  beforeLoad: ({ search }) => {
    const hash = typeof window === 'undefined' ? '' : window.location.hash.slice(1);
    throw redirect({ to: '/login', search: { mode: search.mode }, ...(hash ? { hash } : {}), replace: true });
  },
  head: () => ({ meta: [{ title: 'Sign in — AIN Documents Studio' }, { name: 'description', content: 'Secure access to AIN invoices and delivery notes.' }, { property: 'og:title', content: 'Sign in — AIN Documents Studio' }, { property: 'og:description', content: 'Access your saved trading documents securely.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
});
