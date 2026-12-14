import type { RiskFlag, SessionKind, TeacherSessionItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ListChecks } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { text } from '@/design/system';
import { formatDate, formatDue, formatTime } from '@/lib/dates';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

/** Small building blocks shared by the teacher workspace pages. */

export const SESSION_KIND: Record<SessionKind, string> = {
  LECTURE: 'Lecture',
  LAB: 'Lab',
  TUTORIAL: 'Tutorial',
};

export const RISK_LABEL: Record<RiskFlag, string> = {
  ATTENDANCE: 'Low attendance',
  MISSING_WORK: 'Missing work',
};

export function RiskBadges({ risk }: { risk: RiskFlag[] }) {
  if (!risk.length) return <span className={text.meta}>On track</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {risk.map((r) => (
        <Badge key={r} tone={r === 'ATTENDANCE' ? 'danger' : 'warning'}>
          {RISK_LABEL[r]}
        </Badge>
      ))}
    </span>
  );
}

/** A percentage with a thin bar; under the threshold it turns to the danger colour. */
export function Meter({
  pct,
  threshold,
  label,
  className,
}: {
  pct: number | null;
  threshold?: number;
  label: string;
  className?: string;
}) {
  if (pct == null) return <span className={text.meta}>No data yet</span>;
  const low = threshold != null && pct < threshold;
  return (
    <span className={cn('flex min-w-28 items-center gap-2.5', className)}>
      <ProgressBar
        value={pct}
        label={label}
        fill={low ? 'bg-danger' : 'bg-success'}
        className="flex-1"
      />
      <span className={cn('w-10 text-right text-md font-semibold tabular', low && 'text-danger')}>
        {pct}%
      </span>
    </span>
  );
}

export function sessionTime(s: Pick<TeacherSessionItem, 'startsAt' | 'endsAt'>) {
  return `${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;
}

/** Where a session stands for attendance, with the action when there is one. */
export function SessionAction({
  s,
  size = 'sm',
}: {
  s: TeacherSessionItem;
  size?: 'sm' | 'default';
}) {
  const started = new Date(s.startsAt).getTime() - 15 * 60e3 <= Date.now();
  if (s.takenAt) {
    return (
      <Link
        to="/register/$sessionId"
        params={{ sessionId: s.id }}
        className={cn(text.meta, 'whitespace-nowrap hover:text-ink')}
      >
        <span className="font-semibold text-ink tabular">
          {s.attended}/{s.enrolled}
        </span>{' '}
        present · edit
      </Link>
    );
  }
  if (!started) return <span className={cn(text.meta, 'whitespace-nowrap')}>Not started</span>;
  return (
    <Button asChild size={size}>
      <Link to="/register/$sessionId" params={{ sessionId: s.id }}>
        <ListChecks aria-hidden /> Take attendance
      </Link>
    </Button>
  );
}

/** The institution's attendance threshold, from the overview (usually cached); 75 until known. */
export function useThreshold() {
  return useQuery(teacherQueries.overview()).data?.threshold ?? 75;
}

/** A deadline from the teacher's side: closed ones say when they closed, not that they're overdue. */
export function teacherDue(iso: string) {
  return new Date(iso).getTime() < Date.now()
    ? `Closed ${formatDate(iso, { weekday: 'short', day: 'numeric', month: 'short' })}`
    : formatDue(iso);
}
