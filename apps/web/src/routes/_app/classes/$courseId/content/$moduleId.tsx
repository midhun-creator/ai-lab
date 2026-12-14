import type { ContentActivity, ContentModule } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  ListOrdered,
  Plus,
  Rows3,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { type ModuleView, moduleViewSearch } from '@/components/learning/module-sections';
import { actionError } from '@/components/review/review-parts';
import { ConfirmDialog } from '@/components/teaching/confirm-dialog';
import {
  ActivityRow,
  countSections,
  LOOK,
  ModuleDialog,
  RowMenu,
  SECTIONS,
  type SectionKey,
  sectionOf,
  STATUS_LABEL,
  StatusMenu,
} from '@/components/teaching/content-parts';
import { teacherDue } from '@/components/teaching/parts';
import { ResourceDialog } from '@/components/teaching/resource-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { ProgressRing } from '@/components/ui/progress-ring';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text, tint, tintFor, tintSolid } from '@/design/system';
import { teacherQueries, useDeleteModule, useUpdateModule } from '@/lib/teacher';
import { cn } from '@/lib/utils';

type View = ModuleView;

export const Route = createFileRoute('/_app/classes/$courseId/content/$moduleId')({
  validateSearch: moduleViewSearch,
  component: ModulePage,
});

function ModulePage() {
  const { courseId, moduleId } = Route.useParams();
  const q = useQuery(teacherQueries.content(courseId));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-[640px] rounded-card" />}>
      {(c) => {
        const m = c.modules.find((x) => x.id === moduleId);
        if (!m) {
          return (
            <EmptyState
              icon={Rows3}
              title="This module isn't in the course any more"
              description="It may have been deleted. The course's other modules are still there."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to="/classes/$courseId/content" params={{ courseId }}>
                    <ArrowLeft aria-hidden /> All modules
                  </Link>
                </Button>
              }
            />
          );
        }
        return (
          <Workspace
            key={m.id}
            m={m}
            modules={c.modules}
            enrolled={c.enrolled}
            canEdit={c.canEdit}
            courseId={courseId}
          />
        );
      }}
    </QueryView>
  );
}

interface Ctx {
  m: ContentModule;
  modules: ContentModule[];
  enrolled: number;
  canEdit: boolean;
  courseId: string;
}

/** One module: what's in it at a glance, quick ways to add more, and a section per kind. */
function Workspace(ctx: Ctx) {
  const { m, courseId } = ctx;
  const navigate = useNavigate();
  const { view = 'overview' } = Route.useSearch();
  const [adding, setAdding] = useState<'notes' | 'links' | null>(null);
  const counts = countSections(m);
  const setView = (v: View) =>
    void navigate({
      to: '/classes/$courseId/content/$moduleId',
      params: { courseId, moduleId: m.id },
      search: v === 'overview' ? {} : { view: v },
      replace: true,
    });
  const add = (key: SectionKey) => {
    if (key === 'notes' || key === 'links') setAdding(key);
    else if (key === 'experiments')
      void navigate({
        to: '/classes/$courseId/lab/new',
        params: { courseId },
        search: { module: m.id },
      });
    else void navigate({ to: '/assignments/new', search: { course: courseId, module: m.id } });
  };
  return (
    <div className={layout.stack}>
      <ModuleNav {...ctx} />
      <Hero {...ctx} />
      {ctx.canEdit && <QuickAdd onAdd={add} />}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <Segmented
          label="Module sections"
          value={view}
          onChange={setView}
          options={[
            { value: 'overview', label: 'Overview' },
            ...SECTIONS.map((s) => ({ value: s.key, label: `${s.label} · ${counts[s.key]}` })),
          ]}
        />
      </div>
      {view === 'overview' ? (
        <Overview {...ctx} onOpen={setView} onAdd={add} />
      ) : (
        <SectionPanel {...ctx} section={view} onAdd={() => add(view)} />
      )}
      {ctx.canEdit && (
        <ResourceDialog
          courseId={courseId}
          sectionId={m.id}
          kinds={adding === 'links' ? ['URL', 'VIDEO'] : ['PAGE', 'FILE']}
          open={adding !== null}
          onOpenChange={(o) => !o && setAdding(null)}
        />
      )}
    </div>
  );
}

/** Back to all modules, and a step to the module before or after. */
function ModuleNav({ m, modules, courseId }: Ctx) {
  const i = modules.findIndex((x) => x.id === m.id);
  const prev = modules[i - 1];
  const next = modules[i + 1];
  const step = (to: ContentModule | undefined, dir: 'prev' | 'next') => (
    <Button
      asChild={!!to}
      variant="outline"
      size="icon-sm"
      className={cn(!to && 'invisible')}
      aria-label={to ? `${dir === 'prev' ? 'Previous' : 'Next'} module: ${to.title}` : undefined}
      title={to ? `${to.position}. ${to.title}` : undefined}
    >
      {to ? (
        <Link to="/classes/$courseId/content/$moduleId" params={{ courseId, moduleId: to.id }}>
          {dir === 'prev' ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
        </Link>
      ) : (
        <ChevronLeft aria-hidden />
      )}
    </Button>
  );
  return (
    <div className="flex items-center justify-between gap-3">
      <Link
        to="/classes/$courseId/content"
        params={{ courseId }}
        className={cn(text.meta, 'inline-flex items-center gap-1.5 hover:text-ink')}
      >
        <ArrowLeft className="size-4" aria-hidden /> All modules
      </Link>
      {modules.length > 1 && (
        <div className="flex items-center gap-2">
          {step(prev, 'prev')}
          <span className={cn(text.meta, 'tabular')}>
            {m.position} / {modules.length}
          </span>
          {step(next, 'next')}
        </div>
      )}
    </div>
  );
}

/** The module's banner: its name, whether students can see it, and how far the class has got. */
function Hero({ m, modules, enrolled, canEdit, courseId }: Ctx) {
  const navigate = useNavigate();
  const update = useUpdateModule();
  const del = useDeleteModule();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const tone = tintFor(m.id);
  const published = m.activities.filter((a) => a.status === 'PUBLISHED');
  const hiddenCount = m.activities.length - published.length;
  const reach =
    published.length && enrolled
      ? Math.round(
          (published.reduce((n, a) => n + Math.min(a.reached ?? 0, enrolled), 0) /
            (published.length * enrolled)) *
            100,
        )
      : 0;
  return (
    <section className={cn('relative overflow-hidden rounded-card p-6 sm:p-8', tint[tone])}>
      <span
        aria-hidden
        className={cn(
          'absolute -right-10 -top-16 size-56 rounded-full opacity-40',
          tintSolid[tone],
        )}
      />
      <span
        aria-hidden
        className={cn(
          'absolute bottom-[-60px] right-48 size-32 rounded-full opacity-25',
          tintSolid[tone],
        )}
      />
      <div className="relative flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0 max-w-2xl flex-1 basis-72">
          <p className={cn(text.overline, 'text-current opacity-80')}>
            Module {m.position} of {modules.length}
          </p>
          <h2 className={cn(text.title, 'mt-1 text-ink')}>{m.title}</h2>
          {m.summary && <p className="mt-2 text-md text-ink">{m.summary}</p>}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <StatusMenu
              label={`Module ${m.title}`}
              status={m.status}
              disabled={!canEdit}
              onChange={(status) =>
                update.mutate(
                  { id: m.id, status },
                  {
                    onSuccess: () => toast.success(`Module ${STATUS_LABEL[status].toLowerCase()}`),
                    onError: (e) => toast.error(actionError(e)),
                  },
                )
              }
            />
            {m.status !== 'PUBLISHED' ? (
              <Badge tone="warning">Students can't see this module</Badge>
            ) : (
              <Badge tone="neutral">
                {m.activities.length
                  ? `${published.length} of ${m.activities.length} visible to students`
                  : 'Empty: add something below'}
              </Badge>
            )}
            {hiddenCount > 0 && m.status === 'PUBLISHED' && (
              <Badge tone="info">{hiddenCount} not published</Badge>
            )}
          </div>
        </div>
        <div className="flex items-start gap-2">
          <div className={cn(surface.card, 'flex items-center gap-4 p-4 pr-6')}>
            <ProgressRing value={reach} size={72} stroke={7} label={`Students reached ${reach}%`}>
              <span className="text-lg font-semibold tabular">{reach}%</span>
            </ProgressRing>
            <span>
              <span className={cn(text.bodyStrong, 'block')}>Class progress</span>
              <span className={cn(text.meta, 'block max-w-40')}>
                Of {enrolled} students across {published.length} published{' '}
                {published.length === 1 ? 'item' : 'items'}
              </span>
            </span>
          </div>
          {canEdit && (
            <RowMenu
              label={`module ${m.title}`}
              onEdit={() => setEditing(true)}
              onDelete={() => setDeleting(true)}
            />
          )}
        </div>
      </div>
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
        onConfirm={async () => {
          await del.mutateAsync(m.id);
          void navigate({ to: '/classes/$courseId/content', params: { courseId } });
        }}
      />
    </section>
  );
}

const ADD_HINT: Record<SectionKey, string> = {
  notes: 'A reading or PDF',
  experiments: 'Code, tests and a viva',
  assignments: 'Text or PDF questions',
  links: 'A web page or video',
};

/** One tap to add each kind of thing to this module. */
function QuickAdd({ onAdd }: { onAdd: (k: SectionKey) => void }) {
  return (
    <div className={cn('grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4', layout.gap)}>
      {SECTIONS.map((s) => (
        <button
          key={s.key}
          type="button"
          onClick={() => onAdd(s.key)}
          className={cn(
            surface.card,
            'group flex items-center gap-3 p-4 text-left transition-transform duration-[var(--dur-micro)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft',
          )}
        >
          <IconTile icon={s.icon} tone={s.tone} />
          <span className="min-w-0 flex-1">
            <span className={cn(text.bodyStrong, 'block truncate')}>
              Add {s.key === 'links' ? 'link' : s.label.toLowerCase().replace(/s$/, '')}
            </span>
            <span className={cn(text.meta, 'block truncate')}>{ADD_HINT[s.key]}</span>
          </span>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-shell transition-colors group-hover:bg-accent group-hover:text-primary-foreground">
            <Plus className="size-4" aria-hidden />
          </span>
        </button>
      ))}
    </div>
  );
}

/* ───────────── Overview ───────────── */

function Overview({
  onOpen,
  onAdd,
  ...ctx
}: Ctx & { onOpen: (v: View) => void; onAdd: (k: SectionKey) => void }) {
  const { m } = ctx;
  const now = Date.now();
  const upcoming = m.activities
    .filter((a) => a.dueAt && new Date(a.dueAt).getTime() >= now)
    .sort((a, b) => a.dueAt!.localeCompare(b.dueAt!))
    .slice(0, 4);
  const unseen = m.activities.filter((a) => a.status !== 'PUBLISHED');
  return (
    <div className={layout.stack}>
      <div className={cn('stagger grid grid-cols-1 lg:grid-cols-2', layout.gap)}>
        {SECTIONS.map((s) => (
          <SectionCard
            key={s.key}
            section={s.key}
            items={m.activities.filter((a) => sectionOf(a) === s.key)}
            canEdit={ctx.canEdit}
            onOpen={() => onOpen(s.key)}
            onAdd={() => onAdd(s.key)}
          />
        ))}
      </div>
      <div className={cn('grid grid-cols-1 items-start 2xl:grid-cols-5', layout.gap)}>
        <Card className="p-6 xl:col-span-3">
          <div className="flex items-center gap-3">
            <IconTile icon={ListOrdered} tone="accent" size="sm" />
            <span className="min-w-0 flex-1">
              <h3 className={text.heading}>Running order</h3>
              <p className={text.meta}>Everything in the order students meet it.</p>
            </span>
          </div>
          {m.activities.length ? (
            <ul className="mt-5 divide-y divide-line-soft">
              {m.activities.map((a) => (
                <ActivityRow
                  key={a.id}
                  a={a}
                  module={m}
                  modules={ctx.modules}
                  visible={m.activities.map((x) => x.id)}
                  enrolled={ctx.enrolled}
                  courseId={ctx.courseId}
                  canEdit={ctx.canEdit}
                />
              ))}
            </ul>
          ) : (
            <p className={cn(text.caption, 'mt-4')}>
              Nothing yet. Use the buttons above to add the first piece.
            </p>
          )}
        </Card>
        <div
          className={cn(
            'grid grid-cols-1 items-start sm:grid-cols-2 2xl:col-span-2 2xl:grid-cols-1',
            layout.gap,
          )}
        >
          <Card className="p-6">
            <div className="flex items-center gap-3">
              <IconTile icon={CalendarClock} tone="sand" size="sm" />
              <h3 className={text.heading}>Coming up</h3>
            </div>
            {upcoming.length ? (
              <ul className="mt-4 space-y-3">
                {upcoming.map((a) => (
                  <MiniRow key={a.id} a={a} meta={teacherDue(a.dueAt!)} />
                ))}
              </ul>
            ) : (
              <p className={cn(text.caption, 'mt-3')}>No deadlines ahead in this module.</p>
            )}
          </Card>
          <Card className="p-6">
            <div className="flex items-center gap-3">
              <IconTile icon={EyeOff} tone="clay" size="sm" />
              <h3 className={text.heading}>Not visible yet</h3>
            </div>
            {unseen.length ? (
              <ul className="mt-4 space-y-3">
                {unseen.map((a) => (
                  <MiniRow key={a.id} a={a} meta={STATUS_LABEL[a.status]} />
                ))}
              </ul>
            ) : (
              <p className={cn(text.caption, 'mt-3')}>
                {m.activities.length
                  ? 'Everything here is published.'
                  : 'Drafts and hidden items show up here.'}
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function MiniRow({ a, meta }: { a: ContentActivity; meta: string }) {
  const look = LOOK[a.kind === 'RESOURCE' ? (a.resourceKind ?? 'PAGE') : a.kind]!;
  return (
    <li className="flex items-center gap-3">
      <IconTile icon={look.icon} tone={look.tone} size="sm" />
      <span className="min-w-0 flex-1">
        <span className={cn(text.bodyStrong, 'block truncate')}>{a.title}</span>
        <span className={text.meta}>
          {look.label} · {meta}
        </span>
      </span>
    </li>
  );
}

/** A kind of thing in the module at a glance: how many, the first few, and a way in. */
function SectionCard({
  section,
  items,
  canEdit,
  onOpen,
  onAdd,
}: {
  section: SectionKey;
  items: ContentActivity[];
  canEdit: boolean;
  onOpen: () => void;
  onAdd: () => void;
}) {
  const s = SECTIONS.find((x) => x.key === section)!;
  const published = items.filter((a) => a.status === 'PUBLISHED').length;
  return (
    <Card className="flex flex-col p-6">
      <div className="flex items-start gap-4">
        <IconTile icon={s.icon} tone={s.tone} />
        <span className="min-w-0 flex-1">
          <h3 className={text.heading}>{s.label}</h3>
          <p className={cn(text.meta, 'mt-0.5')}>
            {items.length
              ? `${published} published · ${items.length - published} not yet`
              : s.blurb}
          </p>
        </span>
        <span className="text-4xl font-semibold tabular">{items.length}</span>
      </div>
      {items.length > 0 && (
        <ul className="mt-5 space-y-1">
          {items.slice(0, 3).map((a) => {
            const look = LOOK[a.kind === 'RESOURCE' ? (a.resourceKind ?? 'PAGE') : a.kind]!;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={onOpen}
                  className={cn(
                    surface.row,
                    '-mx-2 flex w-[calc(100%+16px)] items-center gap-3 px-2 py-2 text-left',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      a.status === 'PUBLISHED' ? 'bg-success' : 'bg-line-strong',
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate text-md">
                    {a.kind === 'EXPERIMENT' ? `${a.experimentNo}. ${a.title}` : a.title}
                  </span>
                  <span className={cn(text.meta, 'shrink-0')}>
                    {a.dueAt ? teacherDue(a.dueAt) : look.label}
                  </span>
                </button>
              </li>
            );
          })}
          {items.length > 3 && (
            <li className={cn(text.meta, 'px-2 pt-1')}>and {items.length - 3} more</li>
          )}
        </ul>
      )}
      <div className="mt-auto flex items-center justify-between gap-2 pt-5">
        <Button variant="ghost" size="sm" onClick={onOpen}>
          Open {s.label.toLowerCase()} <ArrowRight aria-hidden />
        </Button>
        {canEdit && (
          <Button variant="outline" size="sm" onClick={onAdd}>
            <Plus aria-hidden /> Add
          </Button>
        )}
      </div>
    </Card>
  );
}

/* ───────────── One section ───────────── */

function SectionPanel({
  section,
  onAdd,
  ...ctx
}: Ctx & { section: SectionKey; onAdd: () => void }) {
  const { m } = ctx;
  const s = SECTIONS.find((x) => x.key === section)!;
  const items = m.activities.filter((a) => sectionOf(a) === section);
  const by = (st: string) => items.filter((a) => a.status === st).length;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start gap-4">
        <IconTile icon={s.icon} tone={s.tone} size="lg" />
        <span className="min-w-0 flex-1 basis-60">
          <h3 className={text.title}>{s.label}</h3>
          <p className={cn(text.caption, 'mt-1')}>{s.blurb}</p>
        </span>
        {ctx.canEdit && items.length > 0 && (
          <Button size="sm" onClick={onAdd}>
            <Plus aria-hidden /> Add {s.one}
          </Button>
        )}
      </div>
      {items.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Badge tone="success">{by('PUBLISHED')} published</Badge>
          {by('DRAFT') > 0 && <Badge tone="info">{by('DRAFT')} draft</Badge>}
          {by('HIDDEN') > 0 && <Badge tone="neutral">{by('HIDDEN')} hidden</Badge>}
        </div>
      )}
      {items.length ? (
        <ul className="mt-5 divide-y divide-line-soft">
          {items.map((a) => (
            <ActivityRow
              key={a.id}
              a={a}
              module={m}
              modules={ctx.modules}
              visible={items.map((x) => x.id)}
              enrolled={ctx.enrolled}
              courseId={ctx.courseId}
              canEdit={ctx.canEdit}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          compact
          className="mt-5"
          icon={s.icon}
          title={`No ${s.label.toLowerCase()} in this module yet`}
          description={s.blurb}
          action={
            ctx.canEdit && (
              <Button size="sm" onClick={onAdd}>
                <Plus aria-hidden /> Add {s.one}
              </Button>
            )
          }
        />
      )}
    </Card>
  );
}
