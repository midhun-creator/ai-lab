import type { ComponentProps, ReactNode } from 'react';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';

/**
 * A content block (Liquid Glass material). `tilt` gives the playful turn (Settings → Tilted
 * cards); `interactive` for a card that is one big link; `solid` for code and dense data.
 */
export function Card({
  className,
  tilt,
  interactive,
  solid,
  ...props
}: ComponentProps<'div'> & { tilt?: 'left' | 'right'; interactive?: boolean; solid?: boolean }) {
  return (
    <div
      data-tilt={tilt}
      className={cn(
        solid ? surface.cardSolid : interactive ? surface.cardInteractive : surface.card,
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  action,
  children,
  ...props
}: ComponentProps<'div'> & { action?: ReactNode }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 p-6 pb-4', className)} {...props}>
      <div className="min-w-0">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
export function CardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 className={cn(text.title, className)} {...props} />;
}
export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('mt-0.5', text.caption, className)} {...props} />;
}
export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('px-6 pb-6', className)} {...props} />;
}

/** A shell-toned area inside a card (empty states, stat wells). */
export function Well({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn(surface.well, className)} {...props} />;
}
