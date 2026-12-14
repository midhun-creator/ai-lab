import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-shell px-1.5 font-sans text-xs font-semibold text-ink-muted',
        className,
      )}
      {...props}
    />
  );
}
