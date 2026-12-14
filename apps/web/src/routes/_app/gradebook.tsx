import { ASSESSMENT_SCHEMES, type GradebookClass } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Calculator, Send } from 'lucide-react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar } from '@/components/ui/progress-bar';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { teacherQueries } from '@/lib/teacher';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/gradebook')({
  component: GradebookPage,
});

/** Where each class's marks stand: typed internal marks, grades waiting to go out, lab sign-off. */
function GradebookPage() {
  const q = useQuery(teacherQueries.gradebook());
  return (
    <>
      <PageHeader
        title="Gradebook"
        subtitle="How complete each course's marks are, and what is waiting to be released"
      />
      <QueryView
        query={q}
        skeleton={
          <div className={cn('grid grid-cols-1 lg:grid-cols-2', layout.gap)}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-64 rounded-card" />
            ))}
          </div>
        }
      >
        {(classes) =>
          classes.length ? (
            <div className={cn('stagger grid grid-cols-1 lg:grid-cols-2', layout.gap)}>
              {classes.map((c) => (
                <ClassMarks key={c.course.id} c={c} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Calculator}
              title="No courses"
              description="Your courses' marks appear here."
            />
          )
        }
      </QueryView>
    </>
  );
}

function ClassMarks({ c }: { c: GradebookClass }) {
  const scheme = ASSESSMENT_SCHEMES[c.course.kind];
  const pct = c.marksExpected ? Math.round((c.marksEntered / c.marksExpected) * 100) : 0;
  const labPct = c.labTotal ? Math.round((c.labVerified / c.labTotal) * 100) : 0;
  const complete = c.marksExpected > 0 && c.marksEntered >= c.marksExpected;
  return (
    <Card className="flex flex-col p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="flex items-center gap-2">
            <CourseTag course={c.course} />
            <span className={text.meta}>
              {scheme.label} · out of {scheme.total}
            </span>
          </span>
          <h2 className={cn(text.heading, 'mt-2')}>{c.course.title}</h2>
          <p className={text.meta}>
            {c.students} students · {c.course.semester}
            {c.updatedAt && ` · marks last changed ${formatRelative(c.updatedAt)}`}
          </p>
        </div>
        {complete ? (
          <Badge tone="success">Marks complete</Badge>
        ) : (
          <Badge tone="warning">In progress</Badge>
        )}
      </div>

      <dl className="mt-6 grid gap-5">
        <div>
          <dt className="flex items-baseline justify-between gap-3">
            <span className={text.label}>Internal marks entered</span>
            <span className={cn(text.meta, 'tabular')}>
              {c.marksEntered} of {c.marksExpected}
            </span>
          </dt>
          <dd className="mt-2">
            <ProgressBar
              value={pct}
              fill={complete ? 'bg-success' : undefined}
              label={`${c.course.code} marks entered`}
            />
          </dd>
        </div>
        {c.labTotal > 0 && (
          <div>
            <dt className="flex items-baseline justify-between gap-3">
              <span className={text.label}>Lab work verified</span>
              <span className={cn(text.meta, 'tabular')}>
                {c.labVerified} of {c.labTotal}
              </span>
            </dt>
            <dd className="mt-2">
              <ProgressBar
                value={labPct}
                fill="bg-success"
                label={`${c.course.code} lab verified`}
              />
            </dd>
          </div>
        )}
        <div className={cn(surface.well, 'flex items-center justify-between gap-3 px-4 py-3')}>
          <dt className={text.body}>Graded, not yet released</dt>
          <dd className={cn('text-xl font-semibold tabular', c.toRelease > 0 && 'text-warning')}>
            {c.toRelease}
          </dd>
        </div>
      </dl>

      <div className="mt-6 flex flex-wrap gap-2 border-t border-line-soft pt-5">
        <Button asChild size="sm">
          <Link to="/classes/$courseId/marks" params={{ courseId: c.course.id }}>
            <Calculator aria-hidden /> Enter marks
          </Link>
        </Button>
        {c.toRelease > 0 && (
          <Button asChild variant="outline" size="sm">
            <Link to="/review">
              <Send aria-hidden /> Release grades
            </Link>
          </Button>
        )}
      </div>
    </Card>
  );
}
