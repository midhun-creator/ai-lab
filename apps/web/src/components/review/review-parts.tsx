import type { ReviewQueue, ReviewStudent } from '@ailab/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { MessageSquareText } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from '@/components/ui/toast';
import { UserAvatar } from '@/components/ui/avatar';
import { StatusBadge } from '@/components/ui/badge';
import { text } from '@/design/system';
import { ApiError } from '@/lib/api';
import { teacherQueries } from '@/lib/teacher';
import { cn, formatRelative } from '@/lib/utils';

/** Avatar, name and registration number. */
export function StudentLine({
  student,
  children,
  size = 'md',
}: {
  student: ReviewStudent;
  children?: ReactNode;
  size?: 'md' | 'sm';
}) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <UserAvatar name={student.fullName} className={size === 'sm' ? 'size-9' : undefined} />
      <span className="min-w-0">
        <span className={cn(size === 'sm' ? text.bodyStrong : text.rowTitle, 'block truncate')}>
          {student.fullName}
        </span>
        <span className={cn(text.meta, 'block truncate')}>
          {student.registrationNo ?? 'No registration number'}
          {children}
        </span>
      </span>
    </span>
  );
}

/** One entry in a review timeline: who, when, what they decided, and their words. */
export function HistoryItem({
  status,
  who,
  at,
  versionNo,
  detail,
  comment,
}: {
  status: string;
  who: string;
  at: string;
  versionNo: number;
  detail?: ReactNode;
  comment: string;
}) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-shell text-ink-muted">
        <MessageSquareText className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status={status} />
          <span className={text.meta}>
            v{versionNo} · {who} · {formatRelative(at)}
          </span>
        </span>
        {detail && <span className={cn(text.bodyStrong, 'mt-1.5 block')}>{detail}</span>}
        {comment && <span className="mt-1.5 block whitespace-pre-wrap text-md">{comment}</span>}
      </span>
    </li>
  );
}

/** Error text for a failed review action. */
export const actionError = (e: unknown, fallback = "Couldn't save that. Try again.") =>
  e instanceof ApiError ? e.message : fallback;

/**
 * After a decision, go straight to the next piece of work of the same kind (the same
 * assignment or experiment first), or back to the queue when nothing is left.
 */
export function useNextInQueue() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async (kind: 'ASSIGNMENT' | 'LAB', currentId: string, groupId: string, done: string) => {
    let queue: ReviewQueue | undefined;
    try {
      queue = await qc.fetchQuery({ ...teacherQueries.review(), staleTime: 0 });
    } catch {
      queue = undefined;
    }
    const pick = <T extends { id: string }>(items: T[], group: (t: T) => string) =>
      items.find((i) => i.id !== currentId && group(i) === groupId) ??
      items.find((i) => i.id !== currentId);
    if (kind === 'ASSIGNMENT') {
      const next = queue
        ? pick(
            queue.assignments.filter((a) => a.status !== 'GRADED'),
            (a) => a.assignment.id,
          )
        : undefined;
      if (next) {
        toast.success(done, { description: `Next: ${next.student.fullName}` });
        void navigate({
          to: '/review/submissions/$submissionId',
          params: { submissionId: next.id },
        });
        return;
      }
    } else {
      const next = queue ? pick(queue.lab, (l) => l.experiment.id) : undefined;
      if (next) {
        toast.success(done, { description: `Next: ${next.student.fullName}` });
        void navigate({ to: '/review/lab/$labId', params: { labId: next.id } });
        return;
      }
    }
    toast.success(done, {
      description:
        kind === 'LAB' ? 'No more lab code is waiting.' : 'No more submissions to grade.',
    });
    void navigate({ to: '/review', search: { tab: kind === 'LAB' ? 'lab' : 'assignments' } });
  };
}
