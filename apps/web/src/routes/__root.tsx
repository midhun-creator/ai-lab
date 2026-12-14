import { surface } from '@/design/system';
import { cn } from '@/lib/utils';
import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import type { AuthContextValue } from '@/lib/auth-context';

export interface RouterContext {
  auth: AuthContextValue;
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
});

function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-page px-4">
      <div
        className={cn(surface.panel, 'animate-enter w-full max-w-[420px] px-8 py-10 text-center')}
      >
        <LogoMark idle className="mx-auto size-20" />
        <p className="mt-6 text-sm font-semibold uppercase tracking-[0.06em] text-ink-muted">404</p>
        <h1 className="mt-1 text-4xl font-semibold tracking-[-0.02em]">Page not found</h1>
        <p className="mt-2 text-base text-ink-muted">
          This page doesn't exist, or you don't have access to it.
        </p>
        <Button asChild className="mt-6">
          <Link to="/">Back to Today</Link>
        </Button>
      </div>
    </div>
  );
}
