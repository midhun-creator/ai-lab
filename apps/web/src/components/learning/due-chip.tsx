import { Clock3 } from 'lucide-react';
import { dueUrgency, formatDue } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** Deadline wording with urgency colour: overdue (red), within two days (amber), later (muted). */
export function DueChip({
  dueAt,
  done,
  className,
}: {
  dueAt: string;
  done?: boolean;
  className?: string;
}) {
  const u = done ? 'later' : dueUrgency(dueAt);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-sm font-medium',
        u === 'overdue' ? 'text-danger' : u === 'soon' ? 'text-warning' : 'text-ink-muted',
        className,
      )}
    >
      <Clock3 className="size-3.5" aria-hidden />
      {formatDue(dueAt)}
    </span>
  );
}
