import { Link } from '@tanstack/react-router';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { text, type Tint } from '@/design/system';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Card } from './card';
import { IconTile } from './icon-tile';

/** KPI card: icon tile, label and an optional link circle; big value; muted comparison. */
export function StatCard({
  icon,
  tone,
  label,
  value,
  caption,
  delta,
  to,
  linkLabel,
  className,
}: {
  icon: LucideIcon;
  tone?: Tint;
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  /** e.g. a <DeltaPill />. */
  delta?: ReactNode;
  to?: string;
  linkLabel?: string;
  className?: string;
}) {
  return (
    <Card className={cn('relative flex flex-col justify-between gap-7 p-6', className)}>
      <div className="flex items-center gap-4">
        <IconTile icon={icon} tone={tone} />
        <h2 className={cn(text.heading, 'min-w-0 flex-1 truncate')}>{label}</h2>
        {to && (
          <Button asChild variant="outline" size="icon-sm" aria-label={linkLabel ?? label}>
            <Link to={to}>
              <ArrowUpRight aria-hidden />
            </Link>
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={text.kpi}>{value}</span>
        {delta}
        {caption && <span className={text.caption}>{caption}</span>}
      </div>
    </Card>
  );
}
