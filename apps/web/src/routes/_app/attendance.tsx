import type { AttendanceSummary } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { CalendarCheck, CircleAlert, ThumbsUp } from 'lucide-react';
import { useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressRing } from '@/components/ui/progress-ring';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text, tintSolid } from '@/design/system';
import { formatDate, formatTimeRange } from '@/lib/dates';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';
import { Count } from '@/components/ui/count';

export const Route = createFileRoute('/_app/attendance')({
  component: AttendancePage,
});

/** Classes in a row needed to reach the threshold from here. */
function toRecover(attended: number, total: number, threshold: number) {
  if (!total || (attended / total) * 100 >= threshold) return 0;
  return Math.ceil((threshold * total - 100 * attended) / (100 - threshold));
}

function AttendancePage() {
  const q = useQuery(studentQueries.attendance());
  return (
    <>
      <PageHeader title="Attendance" subtitle="Every lecture, lab and tutorial this semester" />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(d) => <Body d={d} />}
      </QueryView>
    </>
  );
}

const STATUS_WORD = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  EXCUSED: 'Excused',
} as const;

function Body({ d }: { d: AttendanceSummary }) {
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const pct = d.overall.pct;
  const below = pct != null && pct < d.threshold;
  const need = toRecover(d.overall.attended, d.overall.total, d.threshold);
  const history = d.history.filter((h) => (filter === 'missed' ? h.status === 'ABSENT' : true));

  if (!d.overall.total) {
    return (
      <EmptyState
        icon={CalendarCheck}
        title="No classes yet"
        description="Your attendance appears after your first class is marked."
      />
    );
  }

  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <Card className="flex flex-col items-center gap-6 p-7 sm:flex-row lg:col-span-7">
        <ProgressRing
          value={pct ?? 0}
          size={168}
          stroke={14}
          tone={below ? 'danger' : 'accent'}
          label={`Overall attendance ${pct}%`}
        >
          <span className="text-center">
            <span className="block text-6xl font-semibold tabular">
              {pct == null ? '—' : <Count value={pct} suffix="%" />}
            </span>
            <span className={text.meta}>overall</span>
          </span>
        </ProgressRing>
        <div>
          <p
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold',
              below ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success',
            )}
          >
            {below ? (
              <CircleAlert className="size-4" aria-hidden />
            ) : (
              <ThumbsUp className="size-4" aria-hidden />
            )}
            {below ? `Below ${d.threshold}%` : `Above ${d.threshold}%`}
          </p>
          <p className={cn(text.title, 'mt-3')}>
            {d.overall.attended} of {d.overall.total} classes attended
          </p>
          <p className={cn(text.caption, 'mt-1')}>
            {below
              ? `Attend the next ${need} ${need === 1 ? 'class' : 'classes'} in a row to get back to ${d.threshold}%.`
              : `You need at least ${d.threshold}% to sit the end-semester exams. Late counts as attended.`}
          </p>
        </div>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle>Week by week</CardTitle>
          <CardDescription>Share of classes attended each week</CardDescription>
        </CardHeader>
        <CardContent>
          <WeeklyChart weekly={d.weekly} threshold={d.threshold} />
        </CardContent>
      </Card>

      <Card className="lg:col-span-12">
        <CardHeader>
          <CardTitle>By course</CardTitle>
          <CardDescription>
            The line marks the {d.threshold}% you need in each course
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="stagger-inner divide-y divide-line-soft">
            {d.courses.map((c) => {
              const low = c.pct != null && c.pct < d.threshold;
              const n = toRecover(c.present + c.late, c.total, d.threshold);
              return (
                <li
                  key={c.course.id}
                  className="grid items-center gap-3 py-4 sm:grid-cols-[240px_minmax(0,1fr)_170px]"
                >
                  <div className="min-w-0">
                    <p className={cn(text.bodyStrong, 'truncate')}>{c.course.title}</p>
                    <p className={text.meta}>
                      {c.present + c.late}/{c.total} attended{c.late ? ` · ${c.late} late` : ''}
                    </p>
                  </div>
                  <div className="relative h-3 rounded-full bg-shell">
                    <div
                      className={cn(
                        'animate-grow h-full origin-left rounded-full',
                        low ? 'bg-danger' : tintSolid[c.course.tint],
                      )}
                      style={{ width: `${c.pct ?? 0}%` }}
                    />
                    <span
                      className="absolute -top-1 bottom-[-4px] w-0.5 rounded-full bg-ink"
                      style={{ left: `${d.threshold}%` }}
                      aria-hidden
                    />
                  </div>
                  <div className="flex items-center gap-3 sm:justify-end">
                    {low && (
                      <span className="text-sm font-medium text-danger">Attend {n} more</span>
                    )}
                    <span
                      className={cn(
                        'w-14 text-right text-xl font-semibold tabular',
                        low && 'text-danger',
                      )}
                    >
                      {c.pct == null ? '—' : `${c.pct}%`}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card className="lg:col-span-12">
        <CardHeader
          action={
            <Segmented
              label="Show"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'missed', label: 'Missed' },
              ]}
            />
          }
        >
          <CardTitle>Class history</CardTitle>
          <CardDescription>Most recent first</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length ? (
            <ul className="divide-y divide-line-soft">
              {history.map((h) => (
                <li key={h.id} className="flex items-center gap-4 py-3">
                  <span className="w-16 shrink-0 text-center">
                    <span className="block text-2xl font-semibold tabular">
                      {formatDate(h.startsAt, { day: 'numeric' })}
                    </span>
                    <span className={text.meta}>
                      {formatDate(h.startsAt, { month: 'short', weekday: 'short' })}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn(text.bodyStrong, 'block truncate')}>
                      {h.kind === 'LAB' ? 'Lab' : h.kind === 'TUTORIAL' ? 'Tutorial' : 'Lecture'} ·{' '}
                      {h.course.title}
                    </span>
                    <span className="mt-1 flex items-center gap-3">
                      <CourseTag course={h.course} />
                      <span className={text.meta}>
                        {formatTimeRange(h.startsAt, h.endsAt)} · {h.room}
                      </span>
                    </span>
                  </span>
                  <StatusBadge status={STATUS_WORD[h.status]} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={ThumbsUp}
              title="No missed classes"
              description="You haven't missed a single class."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function WeeklyChart({
  weekly,
  threshold,
}: {
  weekly: AttendanceSummary['weekly'];
  threshold: number;
}) {
  if (!weekly.length) return <p className={text.caption}>No weeks yet.</p>;
  return (
    <div className="relative">
      <div className="flex h-44 items-end gap-3">
        {weekly.map((w) => (
          <div key={w.weekStart} className="flex flex-1 flex-col items-center gap-2">
            <span className="text-sm font-semibold tabular">{w.pct ?? '—'}%</span>
            <div className="relative flex h-32 w-full max-w-14 items-end overflow-hidden rounded-tile bg-shell">
              <div
                className={cn(
                  'animate-grow-up w-full origin-bottom rounded-tile',
                  (w.pct ?? 0) < threshold ? 'bg-data-clay' : 'bg-data-sage',
                )}
                style={{ height: `${w.pct ?? 0}%` }}
              />
            </div>
            <span className={text.meta}>
              {formatDate(w.weekStart, { day: 'numeric', month: 'short' })}
            </span>
          </div>
        ))}
      </div>
      <span
        className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink/40"
        style={{ bottom: `calc(${(threshold / 100) * 128}px + 28px)` }}
        aria-hidden
      />
    </div>
  );
}
