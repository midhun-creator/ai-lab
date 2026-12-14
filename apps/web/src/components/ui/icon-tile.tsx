import type { LucideIcon } from 'lucide-react';
import { iconTile, tint, type Tint } from '@/design/system';
import { cn } from '@/lib/utils';

/** Pastel circle with an icon in the matching deep tone. */
export function IconTile({
  icon: Icon,
  tone = 'accent',
  size,
  className,
}: {
  icon: LucideIcon;
  tone?: Tint;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <span className={cn(iconTile({ size }), tint[tone], className)}>
      <Icon strokeWidth={1.75} aria-hidden />
    </span>
  );
}
