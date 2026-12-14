import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';
import { IconTile } from './icon-tile';

/** The one empty state: icon circle, a short title, one muted sentence, optional action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  compact,
  className,
}: {
  icon: LucideIcon;
  title?: string;
  description: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        surface.well,
        'flex flex-col items-center text-center',
        compact ? 'px-6 py-8' : 'px-6 py-12',
        className,
      )}
    >
      <IconTile icon={icon} size={compact ? 'md' : 'lg'} />
      {title && <p className={cn(text.rowTitle, 'mt-4')}>{title}</p>}
      <p className={cn(text.caption, 'mt-1 max-w-sm', !title && 'mt-3')}>{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
