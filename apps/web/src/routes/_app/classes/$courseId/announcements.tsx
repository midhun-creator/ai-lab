import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Megaphone, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogActions, DialogClose, DialogContent } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import {
  teacherQueries,
  useAnnounce,
  useDeleteAnnouncement,
  useUpdateAnnouncement,
} from '@/lib/teacher';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/announcements')({
  component: ClassAnnouncements,
});

/** Post to the class (every student is notified) and see what was said before. */
function ClassAnnouncements() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.announcements(courseId));
  const c = useQuery(teacherQueries.class(courseId));
  const canPost = !!q.data?.canPost;
  const canDelete = c.data?.role === 'TEACHER';
  const del = useDeleteAnnouncement();
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string; body: string } | null>(null);
  return (
    <div className={cn('grid grid-cols-1 items-start xl:grid-cols-5', layout.gap)}>
      {canPost && <Compose courseId={courseId} students={c.data?.students ?? 0} />}
      <div className={cn(canPost ? 'xl:col-span-3' : 'xl:col-span-5', 'xl:order-first')}>
        <QueryView query={q} skeleton={<Skeleton className="h-80 rounded-card" />}>
          {({ items }) =>
            items.length ? (
              <ol className={cn('stagger', layout.stack)}>
                {items.map((a) => (
                  <li key={a.id}>
                    <Card className="p-6">
                      <div className="flex items-center gap-3">
                        <UserAvatar name={a.author.fullName} className="size-9" />
                        <span className="min-w-0 flex-1">
                          <span className={cn(text.bodyStrong, 'block')}>{a.author.fullName}</span>
                          <span className={text.meta} title={formatDateTime(a.publishedAt)}>
                            {formatRelative(a.publishedAt)}
                            {a.editedAt && (
                              <span title={`Edited ${formatDateTime(a.editedAt)}`}> · edited</span>
                            )}
                          </span>
                        </span>
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${a.title}`}
                            title="Edit"
                            onClick={() => setEditing(a)}
                          >
                            <Pencil aria-hidden />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${a.title}`}
                            title="Delete"
                            onClick={() => setDeleting(a)}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        )}
                      </div>
                      <h2 className={cn(text.heading, 'mt-4')}>{a.title}</h2>
                      <p className="mt-2 whitespace-pre-line text-base">{a.body}</p>
                    </Card>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState
                icon={Megaphone}
                title="Nothing posted yet"
                description="Announcements reach every student in the course."
              />
            )
          }
        </QueryView>
      </div>
      {editing && <EditAnnouncement a={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this announcement?"
        description={`"${deleting?.title ?? ''}" disappears from the course feed. Notifications already sent stay with students.`}
        confirm="Delete"
        done="Announcement deleted"
        onConfirm={() => del.mutateAsync(deleting!.id)}
      />
    </div>
  );
}

function Compose({ courseId, students }: { courseId: string; students: number }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const post = useAnnounce(courseId);
  return (
    <Card className="xl:sticky xl:top-4 xl:col-span-2">
      <CardHeader>
        <CardTitle>New announcement</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            post.mutate(
              { title, body },
              {
                onSuccess: () => {
                  setTitle('');
                  setBody('');
                  toast.success(`Posted to ${students} students`);
                },
                onError: (err) => toast.error(actionError(err)),
              },
            );
          }}
        >
          <FormField id="ann-title" label="Title">
            <Input
              id="ann-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lab moved to Thursday"
            />
          </FormField>
          <FormField id="ann-body" label="Message">
            <Textarea
              id="ann-body"
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </FormField>
          <div className="flex items-center justify-between gap-3">
            <p className={text.meta}>{students} students will be notified.</p>
            <Button type="submit" disabled={!title.trim() || !body.trim() || post.isPending}>
              <Megaphone aria-hidden /> {post.isPending ? 'Posting…' : 'Post'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** Fix a posted announcement. It isn't sent again; students see it marked as edited. */
function EditAnnouncement({
  a,
  onClose,
}: {
  a: { id: string; title: string; body: string };
  onClose: () => void;
}) {
  const update = useUpdateAnnouncement();
  const [title, setTitle] = useState(a.title);
  const [body, setBody] = useState(a.body);
  const changed = title !== a.title || body !== a.body;
  return (
    <Dialog open onOpenChange={(o) => !o && !update.isPending && onClose()}>
      <DialogContent
        title="Edit announcement"
        description="Students see the new text, marked as edited. It isn't sent to them again."
        className="max-w-[560px]"
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            update.mutate(
              { id: a.id, title, body },
              {
                onSuccess: () => {
                  toast.success('Announcement updated');
                  onClose();
                },
                onError: (err) => toast.error(actionError(err)),
              },
            );
          }}
        >
          <FormField id="ann-edit-title" label="Title">
            <Input id="ann-edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <FormField id="ann-edit-body" label="Message">
            <Textarea
              id="ann-edit-body"
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </FormField>
          <DialogActions>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={update.isPending}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={!changed || !title.trim() || !body.trim() || update.isPending}
            >
              {update.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
