import type { PerformanceResponse } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { BarChart3, CalendarCheck, FlaskConical, PenLine } from 'lucide-react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PathLink } from '@/components/ui/path-link';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ProgressRing } from '@/components/ui/progress-ring';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { layout, surface, text, tintSolid } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { useAuth } from '@/lib/auth-context';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';
import { Count } from '@/components/ui/count';

export const Route = createFileRoute('/_app/reports')({
  component: ReportsPage,
});

function ReportsPage() {
  const { hasRole } = useAuth();
  if (!hasRole('STUDENT')) {
    return (
      <>
        <PageHeader title="Reports" />
        <EmptyState
          icon={BarChart3}
          title="Coming in the next phase"
          description="Staff reports arrive in a later phase."
        />
      </>
    );
  }
  return <MyPerformance />;
}

const pctText = (v: number | null) => (v == null ? '—' : `${v}%`);
const pctCount = (v: number | null) => (v == null ? '—' : <Count value={v} suffix="%" />);

function MyPerformance() {
  const q = useQuery(studentQueries.performance());
  return (
    <>
      <PageHeader
        title="My performance"
        subtitle="Marks your teachers have released, attendance and lab progress"
      />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(d) => <Body d={d} />}
      </QueryView>
    </>
  );
}

function Body({ d }: { d: PerformanceResponse }) {
  const o = d.overall;
  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <StatCard
        className="lg:col-span-4"
        icon={PenLine}
        tone="sand"
        label="Assignments"
        value={pctCount(o.assignmentsPct)}
        caption={`${o.submitted} of ${o.assignmentsTotal} submitted · average of released marks`}
        to="/assignments"
      />
      <StatCard
        className="lg:col-span-4"
        icon={FlaskConical}
        tone="sage"
        label="Experiments verified"
        value={
          <>
            <Count value={o.labsVerified} />/{o.labsTotal}
          </>
        }
        caption={`${pctText(o.labPct)} verified so far`}
        to="/lab"
      />
      <StatCard
        className="lg:col-span-4"
        icon={CalendarCheck}
        tone="blue"
        label="Attendance"
        value={pctCount(o.attendancePct)}
        caption="Across all your courses"
        to="/attendance"
      />

      <Card className="lg:col-span-12">
        <CardHeader>
          <CardTitle>By course</CardTitle>
          <CardDescription>Only marks your teachers have released are counted</CardDescription>
        </CardHeader>
        <CardContent>
          <div
            className={cn(
              'stagger-inner grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
              layout.gap,
            )}
          >
            {d.courses.map((c) => {
              const pct = c.marksPossible
                ? Math.round((c.marksEarned / c.marksPossible) * 100)
                : null;
              return (
                <div key={c.course.id} className={cn(surface.well, 'p-5')}>
                  <div className="flex items-start gap-4">
                    <ProgressRing
                      value={pct ?? 0}
                      size={72}
                      stroke={7}
                      label={`Released marks ${pctText(pct)}`}
                    >
                      <span className="text-lg font-semibold tabular">
                        {pct == null ? '—' : pct}
                      </span>
                    </ProgressRing>
                    <div className="min-w-0">
                      <CourseTag course={c.course} link />
                      <p className={cn(text.bodyStrong, 'mt-1 line-clamp-2')}>{c.course.title}</p>
                      <p className={text.meta}>
                        {c.marksPossible
                          ? `${c.marksEarned}/${c.marksPossible} marks released`
                          : 'No marks released yet'}
                      </p>
                    </div>
                  </div>
                  <dl className="mt-5 space-y-3">
                    {[
                      { l: 'Attendance', v: c.attendancePct },
                      { l: 'Assignments', v: c.assignmentsPct },
                      { l: 'Lab verified', v: c.labCompletion },
                    ].map((m) => (
                      <div key={m.l}>
                        <div className="mb-1 flex justify-between">
                          <dt className={text.meta}>{m.l}</dt>
                          <dd className="text-sm font-semibold tabular">{pctText(m.v)}</dd>
                        </div>
                        <ProgressBar
                          value={m.v ?? 0}
                          fill={tintSolid[c.course.tint]}
                          label={`${m.l} ${pctText(m.v)}`}
                        />
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-12">
        <CardHeader>
          <CardTitle>Grades and reviews</CardTitle>
          <CardDescription>Most recent first</CardDescription>
        </CardHeader>
        <CardContent>
          {d.timeline.length ? (
            <ul className="divide-y divide-line-soft">
              {d.timeline.map((f) => (
                <li key={f.id}>
                  <PathLink
                    to={f.link}
                    className={cn(surface.row, '-mx-3 flex items-center gap-4 p-3')}
                  >
                    <span className="w-14 shrink-0 text-center">
                      <span className="block text-xl font-semibold tabular">
                        {formatDate(f.at, { day: 'numeric' })}
                      </span>
                      <span className={text.meta}>{formatDate(f.at, { month: 'short' })}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn(text.bodyStrong, 'block truncate')}>{f.title}</span>
                      <span className="mt-1 flex items-center gap-3">
                        <CourseTag course={f.course} />
                        {f.comment && (
                          <span className={cn(text.meta, 'truncate')}>“{f.comment}”</span>
                        )}
                      </span>
                    </span>
                    <span className="text-xl font-semibold tabular">
                      {f.score ?? '—'}
                      <span className="text-sm text-ink-muted">/{f.maxMarks}</span>
                    </span>
                    <StatusBadge status={f.status} className="hidden sm:inline-flex" />
                  </PathLink>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={BarChart3}
              description="Grades show up here once your teachers release them."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
