import type { ContentActivity, ContentModule, ContentStatus } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  CornerDownRight,
  FileText,
  FlaskConical,
  Link2,
  MoreHorizontal,
  Pencil,
  PenLine,
  Plus,
  Trash2,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { type SectionKey, sectionFor } from '@/components/learning/module-sections';
import { actionError } from '@/components/review/review-parts';
import { EditAssignmentDialog } from '@/components/teaching/assignment-dialog';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import { teacherDue } from '@/components/teaching/parts';
import { EditResourceDialog } from '@/components/teaching/resource-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FormField } from '@/components/ui/form-field';
import { IconTile } from '@/components/ui/icon-tile';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { text, type Tint } from '@/design/system';
import {
  teacherQueries,
  useCreateModule,
  useDeleteActivity,
  useMoveActivity,
  useReorderItems,
  useSetActivityStatus,
  useUpdateModule,
} from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const STATUS_LABEL: Record<ContentStatus, string> = {
  PUBLISHED: 'Published',
  DRAFT: 'Draft',
  HIDDEN: 'Hidden',
};
const STATUS_TONE = { PUBLISHED: 'success', DRAFT: 'info', HIDDEN: 'neutral' } as const;

export const LOOK: Record<string, { icon: LucideIcon; tone: Tint; label: string }> = {
  PAGE: { icon: BookOpen, tone: 'lavender', label: 'Reading' },
  URL: { icon: Link2, tone: 'blue', label: 'Link' },
  VIDEO: { icon: Video, tone: 'clay', label: 'Video' },
  FILE: { icon: FileText, tone: 'blue', label: 'PDF notes' },
  ASSIGNMENT: { icon: PenLine, tone: 'sand', label: 'Assignment' },
  EXPERIMENT: { icon: FlaskConical, tone: 'sage', label: 'Experiment' },
  QUIZ: { icon: PenLine, tone: 'accent', label: 'Quiz' },
};

/* ───────────── The four kinds of thing a module holds ───────────── */

export {
  MODULE_SECTIONS as SECTIONS,
  type SectionKey,
} from '@/components/learning/module-sections';

export function sectionOf(a: ContentActivity): SectionKey {
  return sectionFor(a.kind, a.resourceKind);
}

/** How many of each kind a module holds. */
export function countSections(m: ContentModule) {
  const n: Record<SectionKey, number> = { notes: 0, experiments: 0, assignments: 0, links: 0 };
  for (const a of m.activities) n[sectionOf(a)]++;
  return n;
}

/* ───────────── Small pieces ───────────── */

export function StatusMenu({
  status,
  onChange,
  disabled,
  label,
}: {
  status: ContentStatus;
  onChange: (s: ContentStatus) => void;
  disabled?: boolean;
  label: string;
}) {
  if (disabled) return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${STATUS_LABEL[status]}. Change`}
          className="rounded-full focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft"
        >
          <Badge tone={STATUS_TONE[status]} className="gap-1">
            {STATUS_LABEL[status]} <ChevronDown className="size-3.5" aria-hidden />
          </Badge>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(['PUBLISHED', 'DRAFT', 'HIDDEN'] as const).map((s) => (
          <DropdownMenuItem key={s} disabled={s === status} onSelect={() => onChange(s)}>
            {s === 'PUBLISHED' ? 'Publish' : s === 'DRAFT' ? 'Back to draft' : 'Hide from students'}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** `ids` with the item at `from` moved one step up (-1) or down (+1). */
export function shifted(ids: string[], from: number, by: -1 | 1) {
  const next = [...ids];
  [next[from], next[from + by]] = [next[from + by]!, next[from]!];
  return next;
}

export function RowMenu({
  label,
  onEdit,
  onDelete,
  extra,
}: {
  label: string;
  onEdit: () => void;
  onDelete: () => void;
  /** Items shown above Edit (moving, for example). */
  extra?: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`More for ${label}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {extra && (
          <>
            {extra}
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDelete} tone="danger">
          <Trash2 aria-hidden /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ───────────── One item in a module ───────────── */

/**
 * An item in a list. `visible` is the list as shown (a whole module, or one kind of thing in
 * it): moving up or down swaps the item with its neighbour there, inside the module's order.
 */
export function ActivityRow({
  a,
  module,
  modules,
  visible,
  enrolled,
  courseId,
  canEdit,
}: {
  a: ContentActivity;
  module: ContentModule;
  modules: ContentModule[];
  visible: string[];
  enrolled: number;
  courseId: string;
  canEdit: boolean;
}) {
  const setStatus = useSetActivityStatus();
  const look = LOOK[a.kind === 'RESOURCE' ? (a.resourceKind ?? 'PAGE') : a.kind]!;
  const reachedLabel = a.kind === 'RESOURCE' ? 'finished' : 'submitted';
  const pct = enrolled ? Math.round(((a.reached ?? 0) / enrolled) * 100) : 0;
  const title =
    a.kind === 'EXPERIMENT' ? (
      <Link
        to="/classes/$courseId/lab/$experimentId/edit"
        params={{ courseId, experimentId: a.id }}
        search={{ module: module.id }}
        className="hover:underline"
      >
        Experiment {a.experimentNo}: {a.title}
      </Link>
    ) : a.kind === 'ASSIGNMENT' ? (
      <Link to="/classes/$courseId/assignments" params={{ courseId }} className="hover:underline">
        {a.title}
      </Link>
    ) : (
      a.title
    );
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
      <IconTile icon={look.icon} tone={look.tone} size="sm" />
      <span className="min-w-0 flex-1 basis-48">
        <span className={cn(text.bodyStrong, 'block truncate')}>{title}</span>
        <span className={text.meta}>
          {look.label}
          {a.dueAt && ` · ${teacherDue(a.dueAt)}`}
          {a.maxMarks != null && ` · ${a.maxMarks} marks`}
        </span>
      </span>
      <span className="flex w-36 flex-col items-end gap-1.5" title={`${pct}% of students`}>
        <span className={cn(text.meta, 'tabular')}>
          {a.reached ?? 0}/{enrolled} {reachedLabel}
        </span>
        <span className="h-1 w-full overflow-hidden rounded-full bg-shell" aria-hidden>
          <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
        </span>
      </span>
      <StatusMenu
        label={a.title}
        status={a.status}
        disabled={!canEdit}
        onChange={(status) =>
          setStatus.mutate(
            { id: a.id, status },
            {
              onSuccess: () => toast.success(`${a.title}: ${STATUS_LABEL[status].toLowerCase()}`),
              onError: (e) => toast.error(actionError(e)),
            },
          )
        }
      />
      {canEdit && (
        <ActivityMenu
          a={a}
          courseId={courseId}
          module={module}
          modules={modules}
          visible={visible}
        />
      )}
    </li>
  );
}

/** Move, edit or delete one item. Deleting is only for work nobody has started. */
function ActivityMenu({
  a,
  courseId,
  module,
  modules,
  visible,
}: {
  a: ContentActivity;
  courseId: string;
  module: ContentModule;
  modules: ContentModule[];
  visible: string[];
}) {
  const navigate = useNavigate();
  const reorder = useReorderItems();
  const move = useMoveActivity();
  const fail = (e: unknown) => toast.error(actionError(e));
  const at = visible.indexOf(a.id);
  const step = (by: -1 | 1) => {
    const order = module.activities.map((x) => x.id);
    const other = visible[at + by]!;
    const i = order.indexOf(a.id);
    const j = order.indexOf(other);
    [order[i], order[j]] = [order[j]!, order[i]!];
    reorder.mutate({ sectionId: module.id, ids: order }, { onError: fail });
  };
  const others = modules.filter((m) => m.id !== module.id);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const del = useDeleteActivity();
  const assignments = useQuery({
    ...teacherQueries.assignments(),
    enabled: editing && a.kind === 'ASSIGNMENT',
  });
  const assignment = assignments.data?.assignments.find((x) => x.id === a.id);
  const what =
    a.kind === 'EXPERIMENT' ? 'experiment' : a.kind === 'ASSIGNMENT' ? 'assignment' : 'item';
  return (
    <>
      <RowMenu
        label={a.title}
        onEdit={() =>
          a.kind === 'EXPERIMENT'
            ? void navigate({
                to: '/classes/$courseId/lab/$experimentId/edit',
                params: { courseId, experimentId: a.id },
                search: { module: module.id },
              })
            : setEditing(true)
        }
        onDelete={() => setDeleting(true)}
        extra={
          <>
            <DropdownMenuItem disabled={at <= 0} onSelect={() => step(-1)}>
              <ArrowUp aria-hidden /> Move up
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={at === -1 || at === visible.length - 1}
              onSelect={() => step(1)}
            >
              <ArrowDown aria-hidden /> Move down
            </DropdownMenuItem>
            {others.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Move to module</DropdownMenuLabel>
                {others.map((m) => (
                  <DropdownMenuItem
                    key={m.id}
                    onSelect={() =>
                      move.mutate(
                        { id: a.id, sectionId: m.id },
                        {
                          onSuccess: () => toast.success(`Moved to ${m.title}`),
                          onError: fail,
                        },
                      )
                    }
                  >
                    <CornerDownRight aria-hidden />
                    <span className="truncate">
                      {m.position}. {m.title}
                    </span>
                  </DropdownMenuItem>
                ))}
              </>
            )}
          </>
        }
      />
      {a.kind === 'RESOURCE' && (
        <EditResourceDialog id={a.id} open={editing} onOpenChange={setEditing} />
      )}
      {a.kind === 'ASSIGNMENT' && assignment && (
        <EditAssignmentDialog a={assignment} open={editing} onOpenChange={setEditing} />
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete this ${what}?`}
        description={
          a.reached
            ? `Students have already worked on "${a.title}", so it can't be deleted. Hide it instead: their work is kept.`
            : `"${a.title}" is removed for good. If you only want students to stop seeing it, hide it instead.`
        }
        confirm="Delete"
        done="Deleted"
        onConfirm={() => del.mutateAsync(a.id)}
      />
    </>
  );
}

/* ───────────── Adding and editing a module ───────────── */

/** Add a module (then open it), or (given `editing`) rename it and change its summary. */
export function ModuleDialog({
  courseId,
  editing,
  open: controlled,
  onOpenChange,
  onCreated,
}: {
  courseId: string;
  editing?: ContentModule;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  onCreated?: (id: string) => void;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const [title, setTitle] = useState(editing?.title ?? '');
  const [summary, setSummary] = useState(editing?.summary ?? '');
  const [publish, setPublish] = useState(true);
  const create = useCreateModule(courseId);
  const update = useUpdateModule();
  const pending = create.isPending || update.isPending;
  const fail = (err: unknown) => toast.error(actionError(err));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        if (o && editing) {
          setTitle(editing.title);
          setSummary(editing.summary);
        }
        setOpen(o);
      }}
    >
      {!editing && controlled === undefined && (
        <DialogTrigger asChild>
          <Button size="sm">
            <Plus aria-hidden /> New module
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        title={editing ? 'Edit module' : 'New module'}
        description={
          editing
            ? "Modules group the course's work in teaching order."
            : 'Create the module, then open it to add notes, experiments, assignments and links.'
        }
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (editing)
              update.mutate(
                { id: editing.id, title, summary },
                {
                  onSuccess: () => {
                    setOpen(false);
                    toast.success('Module saved');
                  },
                  onError: fail,
                },
              );
            else
              create.mutate(
                { title, summary, publish },
                {
                  onSuccess: (r) => {
                    setOpen(false);
                    setTitle('');
                    setSummary('');
                    toast.success('Module created');
                    onCreated?.(r.id);
                  },
                  onError: fail,
                },
              );
          }}
        >
          <FormField id={`module-title-${editing?.id ?? 'new'}`} label="Title">
            <Input
              id={`module-title-${editing?.id ?? 'new'}`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={editing ? undefined : 'e.g. Unit 3: Trees and graphs'}
              autoFocus
            />
          </FormField>
          <FormField id={`module-summary-${editing?.id ?? 'new'}`} label="Summary (optional)">
            <Textarea
              id={`module-summary-${editing?.id ?? 'new'}`}
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </FormField>
          {!editing && (
            <label className="flex items-center justify-between gap-3">
              <span>
                <span className={cn(text.body, 'block')}>Publish now</span>
                <span className={text.meta}>
                  Students only ever see the published work inside it.
                </span>
              </span>
              <Switch checked={publish} onCheckedChange={setPublish} aria-label="Publish now" />
            </label>
          )}
          <DialogActions>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!title.trim() || pending}>
              {pending ? 'Saving…' : editing ? 'Save' : 'Create module'}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
