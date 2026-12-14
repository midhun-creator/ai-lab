import type { ReactNode } from 'react';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';

/** One setting: label and a plain-language reason on the left, the control on the right. */
export function SettingRow({
  id,
  label,
  description,
  children,
}: {
  id?: string;
  label: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6',
        surface.divider,
      )}
    >
      <div className="min-w-0">
        <p id={id} className={text.rowTitle}>
          {label}
        </p>
        <p className={text.caption}>{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
