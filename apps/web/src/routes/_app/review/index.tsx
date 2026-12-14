import type { ReviewAssignmentItem, ReviewLabItem, ReviewQueue } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ClipboardCheck, FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { LAB_LABEL } from '@/components/learning/labels';
import { ReleaseButton } from '@/components/review/release-button';
import { StudentLine } from '@/components/review/review-parts';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

type Tab = 'assignments' | 'lab';

export const Route = createFileRoute('/_app/review/')({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => ({
    tab: search.tab === 'lab' || search.tab === 'assignments' ? search.tab : undefined,
  }),
  component: ReviewPage,
});

const when = (iso: string) => formatDate(iso, { day: 'numeric', month: 'short' });

function ReviewPage() {
  const q = useQuery(teacherQueries.review());
  const search = Route.useSearch();
  const [tab, setTab] = useState<Tab | undefined>(search.tab);
  return (
    <>
      <PageHeader title="Review" subtitle="Grade assignments and review lab code, oldest first" />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(queue) => {
          const toGrade = queue.assignments.filter((a) => a.status !== 'GRADED');
          // Open on whichever side has work, unless the teacher picked one.
          const shown: Tab = tab ?? (toGrade.length || !queue.lab.length ? 'assignments' : 'lab');
          return (
            <div className={cn('stagger', layout.stack)}>
              {queue.canRelease && queue.toRelease.length > 0 && <ReleaseCard queue={queue} />}
              <Segmented
                label="Review"
                value={shown}
                onChange={setTab}
                options={[
                  { value: 'assignments', label: `Assignments · ${toGrade.length}` },
                  { value: 'lab', label: `Lab code · ${queue.lab.length}` },
                ]}
              />
              {shown === 'assignments' ? (
                toGrade.length ? (
                  <Card className="p-3">
                    <ul className="stagger-inner">
                      {toGrade.map((a) => (
                        <AssignmentRow key={a.id} a={a} />
                      ))}
                    </ul>
                  </Card>
                ) : (
                  <EmptyState
                    icon={ClipboardCheck}
                    title="Nothing to grade"
                    description="New submissions from your courses appear here, oldest first."
                  />
                )
              ) : queue.lab.length ? (
                <Card className="p-3">
                  <ul className="stagger-inner">
                    {queue.lab.map((l) => (
                      <LabRow key={l.id} l={l} />
                    ))}
                  </ul>
                </Card>
              ) : (
                <EmptyState
                  icon={FlaskConical}
                  title="No code to review"
                  description="When students submit code that passed its tests, it waits here for you."
                />
              )}
            </div>
          );
        }}
      </QueryView>
    </>
  );
}

function AssignmentRow({ a }: { a: ReviewAssignmentItem }) {
  return (
    <li>
      <Link
        to="/review/submissions/$submissionId"
        params={{ submissionId: a.id }}
        className={cn(
          surface.row,
          'flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:flex-nowrap',
        )}
      >
        <span className="min-w-0 flex-1 basis-56">
          <StudentLine student={a.student} />
        </span>
        <span className="min-w-0 flex-1 basis-56">
          <span className={cn(text.bodyStrong, 'block truncate')}>{a.assignment.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <CourseTag course={a.course} />
            <span className={text.meta}>
              {a.versionNo > 1 ? `Version ${a.versionNo} · ` : ''}
              {when(a.submittedAt)}
              {a.hasFile && ' · PDF'}
            </span>
          </span>
        </span>
        <span className="flex items-center gap-2">
          {a.late && <StatusBadge status="Late" />}
          <StatusBadge status="Submitted" className="w-24 justify-center" />
        </span>
      </Link>
    </li>
  );
}

function LabRow({ l }: { l: ReviewLabItem }) {
  return (
    <li>
      <Link
        to="/review/lab/$labId"
        params={{ labId: l.id }}
        className={cn(
          surface.row,
          'flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:flex-nowrap',
        )}
      >
        <span className="min-w-0 flex-1 basis-56">
          <StudentLine student={l.student} />
        </span>
        <span className="min-w-0 flex-1 basis-56">
          <span className={cn(text.bodyStrong, 'block truncate')}>
            Experiment {l.experiment.number}: {l.experiment.title}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <CourseTag course={l.course} />
            <span className={text.meta}>
              Version {l.versionNo} · {when(l.submittedAt)}
            </span>
          </span>
        </span>
        <StatusBadge status={LAB_LABEL[l.status]} className="w-32 justify-center" />
      </Link>
    </li>
  );
}

/** Graded work stays hidden from students until the course teacher releases it. */
function ReleaseCard({ queue }: { queue: ReviewQueue }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ready to release</CardTitle>
      </CardHeader>
      <CardContent>
        <p className={cn(text.caption, '-mt-2 mb-4')}>
          These grades are saved but students can't see them yet.
        </p>
        <ul className="space-y-2">
          {queue.toRelease.map((r) => (
            <li
              key={r.assignmentId}
              className={cn(
                surface.wellRow,
                'flex flex-wrap items-center justify-between gap-3 px-4 py-3',
              )}
            >
              <span className="min-w-0">
                <span className={cn(text.bodyStrong, 'block truncate')}>{r.title}</span>
                <span className="mt-1 flex items-center gap-3">
                  <CourseTag course={r.course} />
                  <span className={text.meta}>
                    {r.count} graded {r.count === 1 ? 'submission' : 'submissions'}
                  </span>
                </span>
              </span>
              <ReleaseButton
                title={r.title}
                ids={queue.assignments
                  .filter((a) => a.status === 'GRADED' && a.assignment.id === r.assignmentId)
                  .map((a) => a.id)}
              />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
