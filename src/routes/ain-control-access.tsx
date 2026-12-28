import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/ain-control-access')({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: '/', replace: true });
  },
});
