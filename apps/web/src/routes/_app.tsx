import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';

/** Layout for every signed-in page. Unauthenticated visitors go to /login and come back afterwards. */
export const Route = createFileRoute('/_app')({
  beforeLoad: ({ context, location }) => {
    if (context.auth?.state.status !== 'authenticated') {
      throw redirect({ to: '/login', search: { redirect: location.href } });
    }
  },
  component: AppLayout,
});

function AppLayout() {
  const { state } = useAuth();
  // The session can end while this layout is mounted (sign-out, revoked elsewhere).
  // Render nothing for that instant: <App> re-runs the route guard, which performs the
  // single redirect to /login. (A second <Navigate> here would race it and loop.)
  if (state.status !== 'authenticated') return null;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
