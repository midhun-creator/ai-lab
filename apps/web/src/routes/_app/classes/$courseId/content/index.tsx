import type { ContentModule } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, ChevronRight, Rows3 } from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import {
  countSections,
  ModuleDialog,
  RowMenu,
  SECTIONS,
  shifted,
  STATUS_LABEL,
  StatusMenu,
} from '@/components/teaching/content-parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text, tint, tintFor, tintSolid } from '@/design/system';
import { teacherQueries, useDeleteModule, useReorderModules, useUpdateModule } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/content/')({
  component: ContentPage,
});

/** The class's modules in teaching order. Open one to add and manage what is in it. */
function ContentPage() {
  const { courseId } = Route.useParams();
  const navigate = useNavigate();
  const q = useQuery(teacherQueries.content(courseId));
  const open = (moduleId: string) =>
    void navigate({ to: '/classes/$courseId/content/$moduleId', params: { courseId, moduleId } });
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
      {(c) => (
        <div className={layout.stack}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={text.caption}>
              {c.modules.length} {c.modules.length === 1 ? 'module' : 'modules'} · open a module to
              add notes, experiments, assignments and links.
            </p>
            {c.canEdit && <ModuleDialog courseId={courseId} onCreated={open} />}
          </div>
          {c.modules.length ? (
            <ol className={cn('stagger', layout.stack)}>
              {c.modules.map((m, i) => (
                <ModuleCard
                  key={m.id}
                  m={m}
                  modules={c.modules}
                  index={i}
                  canEdit={c.canEdit}
                  courseId={courseId}
                />
              ))}
            </ol>
          ) : (
            <EmptyState
              icon={Rows3}
              title="No modules yet"
              description="Start with a module for each unit you teach. Then open it to fill it with notes, experiments, assignments and links."
              action={c.canEdit && <ModuleDialog courseId={courseId} onCreated={open} />}
            />
          )}
        </div>
      )}
    </QueryView>
  );
}

function ModuleCard({
  m,
  modules,
  index,
  canEdit,
  courseId,
}: {
  m: ContentModule;
  modules: ContentModule[];
  index: number;
  canEdit: boolean;
  courseId: string;
}) {
  const reorder = useReorderModules(courseId);
  const updateModule = useUpdateModule();
  const delModule = useDeleteModule();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fail = (e: unknown) => toast.error(actionError(e));
  const moveModule = (by: -1 | 1) =>
    reorder.mutate(
      shifted(
        modules.map((x) => x.id),
        index,
        by,
      ),
      { onSuccess: () => toast.success(`Module moved ${by < 0 ? 'up' : 'down'}`), onError: fail },
    );
  const counts = countSections(m);
  const published = m.activities.filter((a) => a.status === 'PUBLISHED').length;
  const tone = tintFor(m.id);
  return (
    <li>
      <Card className="group relative overflow-hidden">
        <div className="flex flex-wrap items-stretch gap-x-6 gap-y-4 p-5 sm:flex-nowrap">
          <Link
            to="/classes/$courseId/content/$moduleId"
            params={{ courseId, moduleId: m.id }}
            className="flex min-w-0 flex-1 items-center gap-5 rounded-tile focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft"
          >
            <span
              className={cn(
                'relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-tile',
                tint[tone],
              )}
              aria-hidden
            >
              <span
                className={cn(
                  'absolute -right-4 -top-5 size-12 rounded-full opacity-40',
                  tintSolid[tone],
                )}
              />
              <span className="relative text-3xl font-semibold tabular">
                {String(m.position).padStart(2, '0')}
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className={text.overline}>Module {m.position}</span>
              <span className={cn(text.heading, 'mt-0.5 block truncate')}>{m.title}</span>
              {m.summary && (
                <span className={cn(text.caption, 'mt-0.5 line-clamp-1 block')}>{m.summary}</span>
              )}
              <span className="mt-3 flex flex-wrap items-center gap-2">
                {m.activities.length ? (
                  SECTIONS.filter((s) => counts[s.key] > 0).map((s) => (
                    <span
                      key={s.key}
                      className="inline-flex items-center gap-1.5 rounded-full bg-shell py-1 pl-1 pr-3 text-sm"
                    >
                      <IconTile icon={s.icon} tone={s.tone} size="sm" className="size-6" />
                      <span className="font-medium tabular">{counts[s.key]}</span>
                      <span className="text-ink-muted">{s.label}</span>
                    </span>
                  ))
                ) : (
                  <span className={text.meta}>Empty · open it to add content</span>
                )}
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 flex-col items-end justify-between gap-3">
            <div className="flex items-center gap-1">
              {canEdit && modules.length > 1 && (
                <>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move module ${m.title} up`}
                    title="Move up"
                    disabled={reorder.isPending}
                    className={cn(index === 0 && 'invisible')}
                    onClick={() => moveModule(-1)}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move module ${m.title} down`}
                    title="Move down"
                    disabled={reorder.isPending}
                    className={cn(index === modules.length - 1 && 'invisible')}
                    onClick={() => moveModule(1)}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                </>
              )}
              <StatusMenu
                label={`Module ${m.title}`}
                status={m.status}
                disabled={!canEdit}
                onChange={(status) =>
                  updateModule.mutate(
                    { id: m.id, status },
                    {
                      onSuccess: () =>
                        toast.success(`Module ${STATUS_LABEL[status].toLowerCase()}`),
                      onError: fail,
                    },
                  )
                }
              />
              {canEdit && (
                <RowMenu
                  label={`module ${m.title}`}
                  onEdit={() => setEditing(true)}
                  onDelete={() => setDeleting(true)}
                />
              )}
            </div>
            <Link
              to="/classes/$courseId/content/$moduleId"
              params={{ courseId, moduleId: m.id }}
              tabIndex={-1}
              aria-hidden
              className="flex items-center gap-3"
            >
              <span className={cn(text.meta, 'tabular')}>
                {published}/{m.activities.length} published
              </span>
              <span className="grid size-10 place-items-center rounded-full bg-shell transition-transform group-hover:translate-x-0.5">
                <ChevronRight className="size-5" />
              </span>
            </Link>
          </div>
        </div>
      </Card>
      {canEdit && (
        <ModuleDialog courseId={courseId} editing={m} open={editing} onOpenChange={setEditing} />
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete module ${m.position}?`}
        description={
          m.activities.length
            ? 'A module can only be deleted once it is empty. Delete or move what is in it first, or hide the module.'
            : `"${m.title}" is removed for good.`
        }
        confirm="Delete"
        done="Module deleted"
        onConfirm={() => delModule.mutateAsync(m.id)}
      />
    </li>
  );
}
