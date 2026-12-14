import type { ActivityItem } from '@ailab/contracts';
import { Link } from '@tanstack/react-router';
import { Check, ExternalLink, Lock, Timer } from 'lucide-react';
import { activityLook } from '@/components/learning/activity-meta';
import { DueChip } from '@/components/learning/due-chip';
import { StatusBadge } from '@/components/ui/badge';
import { IconTile } from '@/components/ui/icon-tile';
import { surface, text } from '@/design/system';
import { cn } from '@/lib/utils';

/**
 * One row per activity (reading, link, video, experiment, assignment), used wherever a course's
 * content is listed: the module path, "Up next", and the Notes section.
 */
export function ActivityBody({ a, compact }: { a: ActivityItem; compact?: boolean }) {
  const look = activityLook(a.kind, a.meta.resourceKind);
  return (
    <>
      <span className="relative">
        <IconTile icon={look.icon} tone={look.tone} size="sm" />
        {a.completed && (
          <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-accent text-primary-foreground ring-2 ring-surface">
            <Check className="size-2.5" strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn(text.bodyStrong, 'block truncate')}>
          {a.meta.experimentNo != null && (
            <span className="text-ink-muted">Exp {a.meta.experimentNo} · </span>
          )}
          {a.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className={text.meta}>{look.label}</span>
          {a.meta.minutes != null && (
            <span className={cn(text.meta, 'inline-flex items-center gap-1')}>
              <Timer className="size-3.5" aria-hidden /> {a.meta.minutes} min
            </span>
          )}
          {a.meta.dueAt && !compact && <DueChip dueAt={a.meta.dueAt} done={a.completed} />}
          {a.meta.maxMarks != null && !compact && (
            <span className={text.meta}>{a.meta.maxMarks} marks</span>
          )}
        </span>
      </span>
      {a.meta.status && !compact && (
        <StatusBadge status={a.meta.status} className="hidden sm:inline-flex" />
      )}
      {a.meta.resourceKind === 'URL' && (
        <ExternalLink className="size-4 text-ink-muted" aria-hidden />
      )}
    </>
  );
}

export function ActivityLink({
  courseId,
  a,
  compact,
}: {
  courseId: string;
  a: ActivityItem;
  compact?: boolean;
}) {
  const cls = cn(surface.row, 'flex items-center gap-4 p-3');
  if (a.kind === 'EXPERIMENT') {
    return (
      <Link
        to="/courses/$courseId/experiments/$experimentId"
        params={{ courseId, experimentId: a.id }}
        className={cls}
      >
        <ActivityBody a={a} compact={compact} />
      </Link>
    );
  }
  if (a.kind === 'ASSIGNMENT') {
    return (
      <Link to="/assignments/$assignmentId" params={{ assignmentId: a.id }} className={cls}>
        <ActivityBody a={a} compact={compact} />
      </Link>
    );
  }
  return (
    <Link
      to="/courses/$courseId/resources/$resourceId"
      params={{ courseId, resourceId: a.id }}
      className={cls}
    >
      <ActivityBody a={a} compact={compact} />
    </Link>
  );
}

export function LockedRow({ a }: { a: ActivityItem }) {
  return (
    <div className="flex items-center gap-4 p-3 opacity-60" aria-disabled>
      <ActivityBody a={{ ...a, meta: { ...a.meta, status: undefined } }} />
      <Lock className="size-4 text-ink-muted" aria-label="Locked" />
    </div>
  );
}
