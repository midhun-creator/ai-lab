import type { AssignmentItem, AssignmentState } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { CalendarCheck2, PenLine } from 'lucide-react';
import { useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { ASSIGNMENT_LABEL } from '@/components/learning/labels';
import { DueChip } from '@/components/learning/due-chip';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { TeacherAssignments } from '@/components/teaching/teacher-assignments';

export const Route = createFileRoute('/_app/assignments/')({
  component: AssignmentsPage,
});

type Tab = 'todo' | 'submitted' | 'graded';
const IN: Record<Tab, AssignmentState[]> = {
  todo: ['TODO', 'DRAFT', 'RETURNED', 'NOT_OPEN'],
  submitted: ['SUBMITTED'],
  graded: ['RELEASED', 'MISSED'],
};

function AssignmentsPage() {
  const { hasRole } = useAuth();
  if (hasRole('TEACHER')) {
    return (
      <>
        <PageHeader
          title="Assignments"
          subtitle="Set work for your courses and see who has submitted"
        />
        <TeacherAssignments />
      </>
    );
  }
  return <StudentAssignments />;
}

function StudentAssignments() {
  const q = useQuery(studentQueries.assignments());
  const [tab, setTab] = useState<Tab>('todo');
  return (
    <>
      <PageHeader title="Assignments" subtitle="Write, submit and get feedback, all in one place" />
      <QueryView query={q} skeleton={<Skeleton className="h-96 rounded-card" />}>
        {(items) => {
          const count = (t: Tab) => items.filter((i) => IN[t].includes(i.state)).length;
          const shown = items.filter((i) => IN[tab].includes(i.state));
          if (tab !== 'todo') shown.reverse();
          return (
            <div className={cn('stagger', layout.stack)}>
              <Segmented
                label="Assignments"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'todo', label: `To do · ${count('todo')}` },
                  { value: 'submitted', label: `Submitted · ${count('submitted')}` },
                  { value: 'graded', label: `Graded · ${count('graded')}` },
                ]}
              />
              {shown.length ? (
                <Card className="p-3">
                  <ul className="stagger-inner">
                    {shown.map((a) => (
                      <Row key={a.id} a={a} />
                    ))}
                  </ul>
                </Card>
              ) : (
                <EmptyState
                  icon={tab === 'todo' ? CalendarCheck2 : PenLine}
                  title={tab === 'todo' ? 'Nothing to do' : 'Nothing here yet'}
                  description={
                    tab === 'todo'
                      ? 'You have submitted everything that is open. Nice work.'
                      : tab === 'submitted'
                        ? 'Work you submit waits here until your teacher grades it.'
                        : 'Grades appear here once your teacher releases them.'
                  }
                />
              )}
            </div>
          );
        }}
      </QueryView>
    </>
  );
}

function Row({ a }: { a: AssignmentItem }) {
  return (
    <li>
      <Link
        to="/assignments/$assignmentId"
        params={{ assignmentId: a.id }}
        className={cn(surface.row, 'flex items-center gap-4 p-3')}
      >
        <IconTile icon={PenLine} tone="sand" size="sm" />
        <span className="min-w-0 flex-1">
          <span className={cn(text.bodyStrong, 'block truncate')}>{a.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <CourseTag course={a.course} />
            {a.state === 'SUBMITTED' || a.state === 'RELEASED' ? (
              <span className={text.meta}>
                Submitted{' '}
                {a.submittedAt ? formatDate(a.submittedAt, { day: 'numeric', month: 'short' }) : ''}
                {a.late && <span className="font-medium text-warning"> · late</span>}
              </span>
            ) : (
              <DueChip dueAt={a.dueAt} />
            )}
          </span>
        </span>
        <span className="w-20 text-right">
          {a.score != null ? (
            <span className="text-xl font-semibold tabular">
              {a.score}
              <span className="text-sm text-ink-muted">/{a.maxMarks}</span>
            </span>
          ) : (
            <span className={text.meta}>{a.maxMarks} marks</span>
          )}
        </span>
        <StatusBadge
          status={ASSIGNMENT_LABEL[a.state]}
          className="hidden w-24 justify-center sm:inline-flex"
        />
      </Link>
    </li>
  );
}
