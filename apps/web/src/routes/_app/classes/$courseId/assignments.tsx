import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { TeacherAssignmentItem } from '@ailab/contracts';
import { FilePlus2, Pencil, PenLine } from 'lucide-react';
import { useState } from 'react';
import { EditAssignmentDialog } from '@/components/teaching/assignment-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar } from '@/components/ui/progress-bar';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, table, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/assignments')({
  component: ClassAssignments,
});

/** The class's assignments with how many have handed in; grading happens in Review. */
function ClassAssignments() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.assignments());
  const c = useQuery(teacherQueries.class(courseId));
  const [editing, setEditing] = useState<TeacherAssignmentItem | null>(null);
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {(data) => {
        const items = data.assignments.filter((a) => a.course.id === courseId);
        return (
          <div className={layout.stack}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className={text.caption}>
                {items.length} {items.length === 1 ? 'assignment' : 'assignments'} · grade them in
                Review.
              </p>
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link to="/review">Open review</Link>
                </Button>
                {c.data?.role === 'TEACHER' && (
                  <Button asChild size="sm">
                    <Link to="/assignments/new" search={{ course: courseId }}>
                      <FilePlus2 aria-hidden /> New assignment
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
                        <th className={table.th}>Assignment</th>
                        <th className={table.th}>Due</th>
                        <th className={table.th}>Handed in</th>
                        <th className={cn(table.th, 'text-right')}>Marks</th>
                        {c.data?.role === 'TEACHER' && (
                          <th className={table.th}>
                            <span className="sr-only">Edit</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((a) => {
                        const pct = a.enrolled ? Math.round((a.submitted / a.enrolled) * 100) : 0;
                        const past = new Date(a.dueAt) < new Date();
                        return (
                          <tr key={a.id} className={table.row}>
                            <td className={table.td}>
                              <span className={cn(text.bodyStrong, 'block')}>{a.title}</span>
                              <span className={text.meta}>
                                {a.module.title}
                                {a.questionFile && ' · question PDF'}
                                {a.maxAttempts > 1 && ` · ${a.maxAttempts} attempts`}
                              </span>
                            </td>
                            <td className={table.td}>
                              <span className="flex items-center gap-2">
                                {formatDateTime(a.dueAt)}
                                {past && <Badge tone="neutral">Closed</Badge>}
                              </span>
                            </td>
                            <td className={table.td}>
                              <span className="flex min-w-40 items-center gap-2.5">
                                <ProgressBar
                                  value={pct}
                                  label={`${a.title}: ${a.submitted} of ${a.enrolled}`}
                                  className="flex-1"
                                />
                                <span className="tabular">
                                  {a.submitted}/{a.enrolled}
                                </span>
                              </span>
                            </td>
                            <td className={cn(table.td, 'text-right')}>{a.maxMarks}</td>
                            {c.data?.role === 'TEACHER' && (
                              <td className={cn(table.td, 'w-12 text-right')}>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Edit ${a.title}`}
                                  title="Edit"
                                  onClick={() => setEditing(a)}
                                >
                                  <Pencil aria-hidden />
                                </Button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {editing && (
                  <EditAssignmentDialog
                    a={editing}
                    open
                    onOpenChange={(o) => !o && setEditing(null)}
                  />
                )}
              </Card>
            ) : (
              <EmptyState
                icon={PenLine}
                title="No assignments yet"
                description="Set one and students are told straight away."
              />
            )}
          </div>
        );
      }}
    </QueryView>
  );
}
