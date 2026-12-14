import type { QueryClient } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { useEffect } from 'react';
import { LogoMark } from './components/logo';
import { useAuth } from './lib/auth-context';
import { routeTree } from './routeTree.gen';

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    // Real auth is supplied by <RouterProvider context>; the router never loads before that.
    context: { auth: undefined!, queryClient },
    // Nothing loads ahead of a click: a page fetches its code and data when it opens.
    defaultPreload: false,
    // No view transition: the new page swaps in and builds itself in (theme.css, "Page changes").
    scrollRestoration: true,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}

function Splash() {
  return (
    <div
      className="grid min-h-dvh place-items-center bg-page"
      role="status"
      aria-label="Loading AI LAB"
    >
      <LogoMark className="logo-pulse size-14" />
    </div>
  );
}

export function App({ router, queryClient }: { router: AppRouter; queryClient: QueryClient }) {
  const auth = useAuth();
  const status = auth.state.status;

  // Re-run route guards when the session starts or ends (e.g. sign-out in another tab).
  // Skipped while loading: the router is not mounted yet and has no auth context.
  useEffect(() => {
    if (status !== 'loading') void router.invalidate();
  }, [status, router]);

  if (status === 'loading') return <Splash />;
  return <RouterProvider router={router} context={{ auth, queryClient }} />;
}
