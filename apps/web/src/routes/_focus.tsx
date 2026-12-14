import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuth } from '@/lib/auth-context';

/** Full-screen, signed-in pages without the shell (lab workspace; exam mode later). */
export const Route = createFileRoute('/_focus')({
  beforeLoad: ({ context, location }) => {
    if (context.auth?.state.status !== 'authenticated') {
      throw redirect({ to: '/login', search: { redirect: location.href } });
    }
  },
  component: FocusLayout,
});

function FocusLayout() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  return (
    <TooltipProvider delayDuration={250}>
      <Outlet />
    </TooltipProvider>
  );
}
