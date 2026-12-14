import type { ReactNode } from 'react';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';

/** Label/value rows with hairlines between them (account details, profile, metadata). */
export function DetailList({
  items,
  className,
}: {
  items: { label: string; value: ReactNode }[];
  className?: string;
}) {
  return (
    <dl className={className}>
      {items.map((i) => (
        <div
          key={i.label}
          className={cn('flex items-center justify-between gap-4 py-3', surface.divider)}
        >
          <dt className={text.caption}>{i.label}</dt>
          <dd className="truncate text-base font-medium">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
