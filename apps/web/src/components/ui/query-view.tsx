import type { UseQueryResult } from '@tanstack/react-query';
import { CloudOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api';
import { Button } from './button';
import { EmptyState } from './empty-state';

/** Renders a query's three states the same way everywhere: skeleton, error with retry, data. */
export function QueryView<T>({
  query,
  skeleton,
  children,
}: {
  query: UseQueryResult<T>;
  skeleton: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <>{skeleton}</>;
  if (query.isError) {
    const e = query.error;
    const message = e instanceof ApiError ? e.message : 'Something went wrong while loading this.';
    return (
      <EmptyState
        icon={CloudOff}
        title={
          e instanceof ApiError && e.status === 403 ? 'Not available yet' : "Couldn't load this"
        }
        description={message}
        action={
          !(e instanceof ApiError && (e.status === 403 || e.status === 404)) && (
            <Button variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          )
        }
      />
    );
  }
  return <>{children(query.data)}</>;
}

/** A back link above a page title. */
export function BackLink({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-md font-medium text-ink-muted">
      {children}
    </span>
  );
}
