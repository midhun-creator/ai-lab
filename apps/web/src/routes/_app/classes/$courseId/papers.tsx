import type { ContentStatus, TeacherPaperItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { FileQuestion, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { EXAM_LOOK, paperDate, paperDuration } from '@/components/learning/exam-meta';
import { actionError } from '@/components/review/review-parts';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import { PaperDialog } from '@/components/teaching/paper-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { layout, text } from '@/design/system';
import { teacherQueries, useDeletePaper, useSetPaperStatus } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/papers')({
  component: ClassPapers,
});

/** Past papers students revise from: add one, publish it or take it down. */
function ClassPapers() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.papers(courseId));
  const setStatus = useSetPaperStatus();
  const del = useDeletePaper();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TeacherPaperItem | null>(null);
  const toggle = (id: string, title: string, status: ContentStatus) =>
    setStatus.mutate(
      { id, status },
      {
        onSuccess: () =>
          toast.success(status === 'PUBLISHED' ? `${title} published` : `${title} hidden`),
        onError: (e) => toast.error(actionError(e)),
      },
    );
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
      {({ canEdit, items: papers }) => (
        <div className={layout.stack}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={text.caption}>
              Published papers appear under Papers in the student's course.
            </p>
            {canEdit && <PaperDialog courseId={courseId} />}
          </div>
          {papers.length ? (
            <Card className="p-2">
              <ul className="divide-y divide-line-soft">
                {papers.map((p) => {
                  const look = EXAM_LOOK[p.kind];
                  const live = p.status === 'PUBLISHED';
                  return (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3"
                    >
                      <IconTile icon={FileQuestion} tone={look.tone} size="sm" />
                      <span className="min-w-0 flex-1 basis-56">
                        <span className={cn(text.bodyStrong, 'block truncate')}>{p.title}</span>
                        <span className={text.meta}>
                          {look.label} · {paperDate(p)} · {paperDuration(p.durationMinutes)} ·{' '}
                          {p.maxMarks} marks{p.hasFile && ' · PDF'}
                        </span>
                      </span>
                      {canEdit ? (
                        <label className="flex items-center gap-2.5 text-md">
                          <span className={cn(live ? 'text-ink' : 'text-ink-muted')}>
                            {live ? 'Published' : 'Hidden'}
                          </span>
                          <Switch
                            checked={live}
                            disabled={setStatus.isPending}
                            onCheckedChange={(v) =>
                              toggle(p.id, p.title, v ? 'PUBLISHED' : 'HIDDEN')
                            }
                            aria-label={`${p.title}: visible to students`}
                          />
                        </label>
                      ) : (
                        <Badge tone={live ? 'success' : 'neutral'}>
                          {live ? 'Published' : 'Hidden'}
                        </Badge>
                      )}
                      {canEdit && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`More for ${p.title}`}
                            >
                              <MoreHorizontal aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setEditing(p.id)}>
                              <Pencil aria-hidden /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setDeleting(p)} tone="danger">
                              <Trash2 aria-hidden /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </li>
                  );
                })}
              </ul>
              {editing && (
                <PaperDialog
                  courseId={courseId}
                  editId={editing}
                  open
                  onOpenChange={(o) => !o && setEditing(null)}
                />
              )}
              <ConfirmDialog
                open={!!deleting}
                onOpenChange={(o) => !o && setDeleting(null)}
                title="Delete this paper?"
                description={`"${deleting?.title ?? ''}" is removed for good. To only take it away from students, hide it instead.`}
                confirm="Delete"
                done="Paper deleted"
                onConfirm={() => del.mutateAsync(deleting!.id)}
              />
            </Card>
          ) : (
            <EmptyState
              icon={FileQuestion}
              title="No question papers"
              description="Add past papers so students can practise."
            />
          )}
        </div>
      )}
    </QueryView>
  );
}
