import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { FlaskConical, Pencil, Plus, ScanSearch } from 'lucide-react';
import { teacherDue } from '@/components/teaching/parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar } from '@/components/ui/progress-bar';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, table, text } from '@/design/system';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/lab/')({
  component: ClassLab,
});

const STATUS = {
  PUBLISHED: ['Published', 'success'],
  DRAFT: ['Draft', 'info'],
  HIDDEN: ['Hidden', 'neutral'],
} as const;

/** The class's experiments and how far the class is: code sent, corrections, verified. */
function ClassLab() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.lab(courseId));
  const c = useQuery(teacherQueries.class(courseId));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(items) => (
        <div className={layout.stack}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={text.caption}>
              {items.length} experiments · students run code against the tests, then you verify it
              in Review.
            </p>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to="/review" search={{ tab: 'lab' }}>
                  Review code
                </Link>
              </Button>
              {c.data?.role === 'TEACHER' && (
                <Button asChild size="sm">
                  <Link to="/classes/$courseId/lab/new" params={{ courseId }}>
                    <Plus aria-hidden /> New experiment
                  </Link>
                </Button>
              )}
            </div>
          </div>
          {items.length ? (
            <Card className="p-3">
              <div className={cn(table.frame, 'border-0')}>
                <table className={table.table}>
                  <thead>
                    <tr>
                      <th className={table.th}>Experiment</th>
                      <th className={table.th}>Due</th>
                      <th className={cn(table.th, 'text-right')}>Tests</th>
                      <th className={table.th}>Verified</th>
                      <th className={cn(table.th, 'text-right')}>Corrections</th>
                      <th className={table.th}>Status</th>
                      <th className={table.th}>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((e) => {
                      const [label, tone] = STATUS[e.status];
                      return (
                        <tr key={e.id} className={table.row}>
                          <td className={table.td}>
                            <span className={cn(text.bodyStrong, 'block')}>
                              {e.number}. {e.title}
                            </span>
                            <span className={text.meta}>
                              {e.module} · {e.language} · {e.maxMarks} marks
                            </span>
                          </td>
                          <td className={table.td}>{teacherDue(e.dueAt)}</td>
                          <td className={cn(table.td, 'text-right')}>
                            {e.tests}
                            {e.hiddenTests > 0 && (
                              <span className={text.meta}> ({e.hiddenTests} hidden)</span>
                            )}
                          </td>
                          <td className={table.td}>
                            <span className="flex min-w-44 items-center gap-2.5">
                              <ProgressBar
                                value={e.enrolled ? (e.verified / e.enrolled) * 100 : 0}
                                fill="bg-success"
                                label={`${e.title}: ${e.verified} of ${e.enrolled} verified`}
                                className="flex-1"
                              />
                              <span className="tabular">
                                {e.verified}/{e.enrolled}
                              </span>
                            </span>
                            <span className={text.meta}>{e.submitted} sent code</span>
                          </td>
                          <td
                            className={cn(
                              table.td,
                              'text-right',
                              e.corrections > 0 && 'font-semibold text-warning',
                            )}
                          >
                            {e.corrections}
                          </td>
                          <td className={table.td}>
                            <Badge tone={tone}>{label}</Badge>
                          </td>
                          <td className={cn(table.td, 'w-24 text-right')}>
                            <Button asChild variant="ghost" size="icon-sm">
                              <Link
                                to="/integrity/$source/$taskId"
                                params={{ source: 'lab', taskId: e.id }}
                                aria-label={`Similarity check for experiment ${e.number}`}
                                title="Similarity check"
                              >
                                <ScanSearch aria-hidden />
                              </Link>
                            </Button>
                            {c.data?.role === 'TEACHER' && (
                              <Button asChild variant="ghost" size="icon-sm">
                                <Link
                                  to="/classes/$courseId/lab/$experimentId/edit"
                                  params={{ courseId, experimentId: e.id }}
                                  aria-label={`Edit experiment ${e.number}`}
                                  title="Edit"
                                >
                                  <Pencil aria-hidden />
                                </Link>
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <EmptyState
              icon={FlaskConical}
              title="No experiments yet"
              description="Write the aim and the test cases; students code against them."
            />
          )}
        </div>
      )}
    </QueryView>
  );
}
