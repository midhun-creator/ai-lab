import type { ModuleItem } from '@ailab/contracts';
import { Check, ChevronRight, Layers, Lock, Megaphone } from 'lucide-react';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { ActivityLink } from '@/components/learning/activity-row';
import { useCourse } from '@/components/learning/course-sections';
import { MODULE_SECTIONS, sectionFor } from '@/components/learning/module-sections';
import { StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailList } from '@/components/ui/detail-list';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { layout, text, tint, tintFor, tintSolid } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { cn, formatRelative } from '@/lib/utils';
import type { CourseDetail } from '@ailab/contracts';

/** The course's learning path: modules in order, announcements, what's next and the basics. */
export const Route = createFileRoute('/_app/courses/$courseId/_course/')({
  // Teachers manage marks from the course; the learning path is the student's view.
  beforeLoad: ({ context, params }) => {
    const roles = context.auth?.state.me?.roles ?? [];
    if (roles.some((r) => r.role === 'TEACHER') && !roles.some((r) => r.role === 'STUDENT')) {
      throw redirect({ to: '/courses/$courseId/marks', params });
    }
  },
  component: OverviewSection,
});

function OverviewSection() {
  const c = useCourse();
  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <section aria-label="Modules" className={cn('stagger-inner lg:col-span-8', layout.stack)}>
        {c.modules.length > 0 && (
          <p className={text.caption}>
            {c.modules.length} {c.modules.length === 1 ? 'module' : 'modules'} · open one to see its
            notes, experiments, assignments and links.
          </p>
        )}
        {c.modules.map((m) => (
          <ModuleCard key={m.id} courseId={c.id} m={m} />
        ))}
        {!c.modules.length && (
          <EmptyState icon={Layers} description="Your teacher hasn't added any modules yet." />
        )}
      </section>

      <div className={cn('lg:col-span-4', layout.stack)}>
        <Card tilt="right">
          <CardHeader>
            <CardTitle>Up next here</CardTitle>
            <CardDescription>Open work in this course</CardDescription>
          </CardHeader>
          <CardContent>
            <UpNext c={c} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Announcements</CardTitle>
          </CardHeader>
          <CardContent>
            <Announcements c={c} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>About</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: 'Code', value: c.code },
                { label: 'Credits', value: c.credits ?? '—' },
                { label: 'Semester', value: c.semester },
                { label: 'Department', value: c.department },
                { label: 'Teacher', value: c.teachers.map((t) => t.fullName).join(', ') },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Announcements({ c }: { c: CourseDetail }) {
  if (!c.announcements.length) {
    return <EmptyState compact icon={Megaphone} description="No announcements yet." />;
  }
  return (
    <ul className="space-y-5">
      {c.announcements.map((a) => (
        <li key={a.id} className="flex gap-3">
          <IconTile icon={Megaphone} tone="blue" size="sm" />
          <div className="min-w-0">
            <p className={text.bodyStrong}>{a.title}</p>
            <p className={cn(text.meta, 'mt-0.5')}>
              {a.author.fullName} · {formatRelative(a.publishedAt)}
              {a.editedAt && ' · edited'}
            </p>
            <p className={cn(text.caption, 'mt-1.5')}>{a.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function UpNext({ c }: { c: CourseDetail }) {
  const open = c.modules
    .filter((m) => m.state === 'OPEN')
    .flatMap((m) => m.activities)
    .filter((a) => !a.completed)
    .slice(0, 4);
  if (!open.length) {
    return (
      <EmptyState
        compact
        icon={Check}
        title="All done"
        description="Everything open in this course is complete."
      />
    );
  }
  return (
    <ul className="-mx-2">
      {open.map((a) => (
        <li key={a.id}>
          <ActivityLink courseId={c.id} a={a} compact />
        </li>
      ))}
    </ul>
  );
}

/** A module at a glance: what's in it and how far you are. Opens the module's own page. */
function ModuleCard({ courseId, m }: { courseId: string; m: ModuleItem }) {
  const closed = m.state !== 'OPEN';
  const done = m.progress === 100 && m.activities.length > 0;
  const tone = tintFor(m.id);
  const counts = MODULE_SECTIONS.map((s) => ({
    s,
    n: m.activities.filter((a) => sectionFor(a.kind, a.meta.resourceKind) === s.key).length,
  })).filter((x) => x.n > 0);
  return (
    <Card className={cn('group overflow-hidden', closed && 'bg-surface/70')}>
      <Link
        to="/courses/$courseId/modules/$moduleId"
        params={{ courseId, moduleId: m.id }}
        resetScroll={false}
        className="flex items-center gap-5 p-5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-accent-soft"
      >
        <span
          className={cn(
            'relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-tile',
            closed ? 'bg-shell text-ink-muted' : tint[tone],
          )}
          aria-hidden
        >
          {!closed && (
            <span
              className={cn(
                'absolute -right-4 -top-5 size-10 rounded-full opacity-40',
                tintSolid[tone],
              )}
            />
          )}
          <span className="relative text-2xl font-semibold tabular">
            {done ? (
              <Check className="size-6" />
            ) : closed ? (
              <Lock className="size-5" />
            ) : (
              String(m.position).padStart(2, '0')
            )}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={text.overline}>Module {m.position}</span>
          <span className={cn(text.heading, 'block truncate', closed && 'text-ink-muted')}>
            {m.title}
          </span>
          <span className={cn(text.caption, 'block truncate')}>
            {m.state === 'LOCKED'
              ? m.lockReason
              : m.state === 'SCHEDULED' && m.availableFrom
                ? `Opens ${formatDate(m.availableFrom, { weekday: 'long', day: 'numeric', month: 'long' })}`
                : m.summary}
          </span>
          {counts.length > 0 && (
            <span className="mt-2.5 flex flex-wrap items-center gap-2">
              {counts.map(({ s, n }) => (
                <span
                  key={s.key}
                  className="inline-flex items-center gap-1.5 rounded-full bg-shell py-1 pl-1 pr-3 text-sm"
                >
                  <IconTile icon={s.icon} tone={s.tone} size="sm" className="size-6" />
                  <span className="font-medium tabular">{n}</span>
                  <span className="text-ink-muted">{s.label}</span>
                </span>
              ))}
            </span>
          )}
        </span>
        {m.state === 'OPEN' ? (
          <span className="hidden items-center gap-3 sm:flex">
            <span className="w-24">
              <span className="block h-1.5 overflow-hidden rounded-full bg-shell">
                <span
                  className="block h-full rounded-full bg-accent"
                  style={{ width: `${m.progress}%` }}
                />
              </span>
            </span>
            <span className="w-10 text-right text-sm font-semibold tabular">{m.progress}%</span>
          </span>
        ) : (
          <StatusBadge status={m.state === 'LOCKED' ? 'Locked' : 'Scheduled'} />
        )}
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-shell transition-transform group-hover:translate-x-0.5">
          <ChevronRight className="size-5" aria-hidden />
        </span>
      </Link>
    </Card>
  );
}
