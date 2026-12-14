import type { ComponentProps } from 'react';
import { badge, statusTone, type Tone } from '@/design/system';
import { cn } from '@/lib/utils';

/** Status chips always carry words; colour is never the only signal (DESIGN.md §10). */
export function Badge({ className, tone, ...props }: ComponentProps<'span'> & { tone?: Tone }) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}

/** A workflow status, coloured the same way on every page (design/system.ts → statusTone). */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge tone={statusTone[status] ?? 'neutral'} className={className}>
      {status}
    </Badge>
  );
}

/** Small change pill next to a big number (↗ +6.7%). */
export function DeltaPill({ value, className }: { value: number; className?: string }) {
  const up = value >= 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-sm font-semibold tabular',
        up ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
        className,
      )}
    >
      <span aria-hidden>{up ? '↗' : '↘'}</span>
      {up ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  );
}
