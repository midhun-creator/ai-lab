import type { ActivityItem, CourseDetail, ModuleItem } from '@ailab/contracts';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  ListOrdered,
  Lock,
} from 'lucide-react';
import { type CSSProperties } from 'react';
import { ActivityBody, ActivityLink, LockedRow } from '@/components/learning/activity-row';
import { useCourse } from '@/components/learning/course-sections';
import {
  MODULE_SECTIONS,
  type ModuleView,
  moduleViewSearch,
  type SectionKey,
  sectionFor,
} from '@/components/learning/module-sections';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Segmented } from '@/components/ui/segmented';
import { layout, surface, text, tint, tintFor, tintSolid } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';

/**
 * One module of a course, organised like the teacher's module workspace: an overview, then a
 * section each for notes, experiments, assignments, and links and media.
 */
export const Route = createFileRoute('/_app/courses/$courseId/_course/modules/$moduleId')({
  validateSearch: moduleViewSearch,
  component: ModulePage,
});

const sectionOf = (a: ActivityItem) => sectionFor(a.kind, a.meta.resourceKind);

function ModulePage() {
  const c = useCourse();
  const { moduleId } = Route.useParams();
  const m = c.modules.find((x) => x.id === moduleId);
  if (!m) {
    return (
      <EmptyState
        icon={Layers}
        title="This module isn't available"
        description="Your teacher may have moved or removed it. The course's other modules are still here."
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/courses/$courseId" params={{ courseId: c.id }}>
              <ArrowLeft aria-hidden /> All modules
            </Link>
          </Button>
        }
      />
    );
  }
  return <ModuleView key={m.id} c={c} m={m} />;
}

function ModuleView({ c, m }: { c: CourseDetail; m: ModuleItem }) {
  const navigate = useNavigate();
  const { view = 'overview' } = Route.useSearch();
  const open = m.state === 'OPEN';
  const counts = Object.fromEntries(
    MODULE_SECTIONS.map((s) => [s.key, m.activities.filter((a) => sectionOf(a) === s.key).length]),
  ) as Record<SectionKey, number>;
  const setView = (v: ModuleView) =>
    void navigate({
      to: '/courses/$courseId/modules/$moduleId',
      params: { courseId: c.id, moduleId: m.id },
      search: v === 'overview' ? {} : { view: v },
      replace: true,
      resetScroll: false,
    });
  return (
    <div className={layout.stack}>
      <ModuleNav c={c} m={m} />
      <Hero c={c} m={m} />
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <Segmented
          label="Module sections"
          value={view}
          onChange={setView}
          options={[
            { value: 'overview', label: 'Overview' },
            ...MODULE_SECTIONS.map((s) => ({
              value: s.key,
              label: `${s.label} · ${counts[s.key]}`,
            })),
          ]}
        />
      </div>
      {view === 'overview' ? (
        <Overview c={c} m={m} open={open} onOpen={setView} />
      ) : (
        <SectionPanel c={c} m={m} open={open} section={view} />
      )}
    </div>
  );
}

/** Back to the course's modules, and a step to the module before or after. */
function ModuleNav({ c, m }: { c: CourseDetail; m: ModuleItem }) {
  const i = c.modules.findIndex((x) => x.id === m.id);
  const step = (to: ModuleItem | undefined, dir: 'prev' | 'next') => (
    <Button
      asChild={!!to}
      variant="outline"
      size="icon-sm"
      className={cn(!to && 'invisible')}
      aria-label={to ? `${dir === 'prev' ? 'Previous' : 'Next'} module: ${to.title}` : undefined}
      title={to ? `${to.position}. ${to.title}` : undefined}
    >
      {to ? (
        <Link
          to="/courses/$courseId/modules/$moduleId"
          params={{ courseId: c.id, moduleId: to.id }}
          resetScroll={false}
        >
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
        to="/courses/$courseId"
        params={{ courseId: c.id }}
        resetScroll={false}
        className={cn(text.meta, 'inline-flex items-center gap-1.5 hover:text-ink')}
      >
        <ArrowLeft className="size-4" aria-hidden /> All modules
      </Link>
      {c.modules.length > 1 && (
        <div className="flex items-center gap-2">
          {step(c.modules[i - 1], 'prev')}
          <span className={cn(text.meta, 'tabular')}>
            {m.position} / {c.modules.length}
          </span>
          {step(c.modules[i + 1], 'next')}
        </div>
      )}
    </div>
  );
}

/** The module's banner, in the same colour the teacher sees it in, with your progress. */
function Hero({ c, m }: { c: CourseDetail; m: ModuleItem }) {
  const tone = tintFor(m.id);
  const done = m.activities.filter((a) => a.completed).length;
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
            Module {m.position} of {c.modules.length}
          </p>
          <h2 className={cn(text.title, 'mt-1 text-ink')}>{m.title}</h2>
          {m.summary && <p className="mt-2 text-md text-ink">{m.summary}</p>}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {m.state === 'LOCKED' ? (
              <Badge tone="neutral" className="gap-1">
                <Lock className="size-3.5" aria-hidden /> Locked
              </Badge>
            ) : m.state === 'SCHEDULED' ? (
              <Badge tone="info">
                Opens{' '}
                {m.availableFrom
                  ? formatDate(m.availableFrom, { weekday: 'long', day: 'numeric', month: 'long' })
                  : 'soon'}
              </Badge>
            ) : m.progress === 100 && m.activities.length ? (
              <Badge tone="success" className="gap-1">
                <Check className="size-3.5" aria-hidden /> Complete
              </Badge>
            ) : (
              <Badge tone="neutral">
                {m.activities.length
                  ? `${m.activities.length} ${m.activities.length === 1 ? 'item' : 'items'}`
                  : 'Nothing added yet'}
              </Badge>
            )}
          </div>
        </div>
        <div className={cn(surface.card, 'flex items-center gap-4 p-4 pr-6')}>
          <ProgressRing value={m.progress} size={72} stroke={7} label={`Progress ${m.progress}%`}>
            <span className="text-lg font-semibold tabular">{m.progress}%</span>
          </ProgressRing>
          <span>
            <span className={cn(text.bodyStrong, 'block')}>Your progress</span>
            <span className={cn(text.meta, 'block max-w-40')}>
              {done} of {m.activities.length} done
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}

/* ───────────── Overview ───────────── */

function Overview({
  c,
  m,
  open,
  onOpen,
}: {
  c: CourseDetail;
  m: ModuleItem;
  open: boolean;
  onOpen: (v: ModuleView) => void;
}) {
  const next = open ? m.activities.find((a) => !a.completed) : undefined;
  return (
    <div className={layout.stack}>
      {!open && (
        <Card className="flex items-center gap-4 p-5">
          <IconTile icon={Lock} tone="clay" />
          <p className={text.caption}>
            {m.state === 'LOCKED'
              ? (m.lockReason ?? 'This module opens later.')
              : 'This module opens on its date. You can see what is coming.'}
          </p>
        </Card>
      )}
      {next && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-4 p-5">
            <span className="min-w-0 flex-1 basis-60">
              <span className={text.overline}>Continue where you left off</span>
              <span className="-mx-3 mt-1 flex items-center gap-4 px-3">
                <ActivityBody a={next} />
              </span>
            </span>
            <ContinueButton courseId={c.id} a={next} />
          </div>
        </Card>
      )}
      <div className={cn('stagger grid grid-cols-1 lg:grid-cols-2', layout.gap)}>
        {MODULE_SECTIONS.map((s) => {
          const items = m.activities.filter((a) => sectionOf(a) === s.key);
          const done = items.filter((a) => a.completed).length;
          return (
            <Card key={s.key} className="flex flex-col p-6">
              <div className="flex items-start gap-4">
                <IconTile icon={s.icon} tone={s.tone} />
                <span className="min-w-0 flex-1">
                  <h3 className={text.heading}>{s.label}</h3>
                  <p className={cn(text.meta, 'mt-0.5')}>
                    {items.length ? `${done} of ${items.length} done` : s.studentBlurb}
                  </p>
                </span>
                <span className="text-4xl font-semibold tabular">{items.length}</span>
              </div>
              {items.length > 0 && (
                <>
                  <ProgressBar
                    value={(done / items.length) * 100}
                    className="mt-4 h-1.5"
                    fill={tintSolid[s.tone]}
                    label={`${s.label} done`}
                  />
                  <ul className="-mx-3 mt-3">
                    {items.slice(0, 3).map((a) => (
                      <li key={a.id}>
                        {open ? (
                          <ActivityLink courseId={c.id} a={a} compact />
                        ) : (
                          <LockedRow a={a} />
                        )}
                      </li>
                    ))}
                  </ul>
                  {items.length > 3 && (
                    <p className={cn(text.meta, 'mt-1')}>and {items.length - 3} more</p>
                  )}
                </>
              )}
              {items.length > 0 && (
                <div className="mt-auto pt-4">
                  <Button variant="ghost" size="sm" onClick={() => onOpen(s.key)}>
                    Open {s.label.toLowerCase()} <ArrowRight aria-hidden />
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>
      <Card className="p-6">
        <div className="flex items-center gap-3">
          <IconTile icon={ListOrdered} tone="accent" size="sm" />
          <span>
            <h3 className={text.heading}>Everything in order</h3>
            <p className={text.meta}>The module, the way your teacher set it out.</p>
          </span>
        </div>
        <ActivityList c={c} items={m.activities} open={open} />
      </Card>
    </div>
  );
}

function ContinueButton({ courseId, a }: { courseId: string; a: ActivityItem }) {
  const label = a.kind === 'RESOURCE' ? 'Open' : a.kind === 'EXPERIMENT' ? 'Start' : 'View';
  return (
    <Button asChild size="sm">
      {a.kind === 'EXPERIMENT' ? (
        <Link
          to="/courses/$courseId/experiments/$experimentId"
          params={{ courseId, experimentId: a.id }}
        >
          {label} <ArrowRight aria-hidden />
        </Link>
      ) : a.kind === 'ASSIGNMENT' ? (
        <Link to="/assignments/$assignmentId" params={{ assignmentId: a.id }}>
          {label} <ArrowRight aria-hidden />
        </Link>
      ) : (
        <Link to="/courses/$courseId/resources/$resourceId" params={{ courseId, resourceId: a.id }}>
          {label} <ArrowRight aria-hidden />
        </Link>
      )}
    </Button>
  );
}

function ActivityList({
  c,
  items,
  open,
}: {
  c: CourseDetail;
  items: ActivityItem[];
  open: boolean;
}) {
  if (!items.length) {
    return <p className={cn(text.caption, 'mt-4')}>Your teacher hasn't added anything here yet.</p>;
  }
  return (
    <ul className="stagger-inner -mx-3 mt-4">
      {items.map((a, i) => (
        <li key={a.id} style={{ '--i': i } as CSSProperties}>
          {open ? <ActivityLink courseId={c.id} a={a} /> : <LockedRow a={a} />}
        </li>
      ))}
    </ul>
  );
}

/* ───────────── One section ───────────── */

function SectionPanel({
  c,
  m,
  open,
  section,
}: {
  c: CourseDetail;
  m: ModuleItem;
  open: boolean;
  section: SectionKey;
}) {
  const s = MODULE_SECTIONS.find((x) => x.key === section)!;
  const items = m.activities.filter((a) => sectionOf(a) === section);
  const done = items.filter((a) => a.completed).length;
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center gap-4">
        <IconTile icon={s.icon} tone={s.tone} size="lg" />
        <span className="min-w-0 flex-1 basis-60">
          <h3 className={text.title}>{s.label}</h3>
          <p className={cn(text.caption, 'mt-1')}>{s.studentBlurb}</p>
        </span>
        {items.length > 0 && (
          <span className="w-40">
            <span className={cn(text.meta, 'mb-1.5 block text-right tabular')}>
              {done} of {items.length} done
            </span>
            <ProgressBar
              value={(done / items.length) * 100}
              fill={tintSolid[s.tone]}
              label={`${s.label} done`}
            />
          </span>
        )}
      </div>
      {items.length ? (
        <ActivityList c={c} items={items} open={open} />
      ) : (
        <EmptyState
          compact
          className="mt-5"
          icon={s.icon}
          title={`No ${s.label.toLowerCase()} in this module`}
          description="When your teacher adds some, they appear here."
        />
      )}
    </Card>
  );
}
