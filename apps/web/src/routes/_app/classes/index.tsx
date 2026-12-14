import {
  ASSESSMENT_SCHEMES,
  type ArchivedClassItem,
  type TeacherClassItem,
} from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Archive, ArchiveRestore, ChevronDown, ChevronRight, Library, Plus } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { CourseTag } from '@/components/learning/course-tag';
import { actionError } from '@/components/review/review-parts';
import { PageHeader } from '@/components/shell/page-header';
import { Meter, sessionTime, useThreshold } from '@/components/teaching/parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text, tint as tintBg, tintSolid, surface } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { teacherQueries, useUpdateClass } from '@/lib/teacher';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/')({
  component: ClassesPage,
});

/** The classes a teacher runs, each as a wide row of its vital signs with a way in. */
function ClassesPage() {
  const q = useQuery(teacherQueries.classes());
  return (
    <>
      <PageHeader
        title="Courses"
        subtitle="Everything you teach this semester, one course per row"
      />
      <div className="mb-5 flex justify-end">
        <Button asChild>
          <Link to="/classes/new">
            <Plus aria-hidden /> New course
          </Link>
        </Button>
      </div>
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-36 rounded-card" />
            ))}
          </div>
        }
      >
        {(classes) =>
          classes.length ? (
            <ul className={cn('stagger', layout.stack)}>
              {classes.map((c) => (
                <ClassRow key={c.id} c={c} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={Library}
              title="No courses yet"
              description="Create a course, or one appears here when you're added to one."
              action={
                <Button asChild>
                  <Link to="/classes/new">
                    <Plus aria-hidden /> New course
                  </Link>
                </Button>
              }
            />
          )
        }
      </QueryView>
      <div className="mt-5">
        <Archived />
      </div>
    </>
  );
}

/** Archived classes stay restorable: they come back as drafts, hidden from students. */
function Archived() {
  const q = useQuery(teacherQueries.archivedClasses());
  const [open, setOpen] = useState(false);
  if (!q.data?.length) return null;
  return (
    <Card className="p-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(surface.row, 'flex w-full items-center gap-3 px-3 py-2 text-left')}
      >
        <Archive className="size-4 text-ink-muted" aria-hidden />
        <span className={cn(text.bodyStrong, 'flex-1')}>Archived classes · {q.data.length}</span>
        <ChevronDown
          className={cn(
            'size-4 text-ink-muted transition-transform duration-[var(--dur-micro)]',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>
      {open && (
        <ul className="mt-1 divide-y divide-line-soft">
          {q.data.map((c) => (
            <ArchivedRow key={c.id} c={c} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ArchivedRow({ c }: { c: ArchivedClassItem }) {
  const restore = useUpdateClass(c.id);
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-3">
      <CourseTag course={c} />
      <span className="min-w-0 flex-1">
        <span className={cn(text.bodyStrong, 'block truncate')}>{c.title}</span>
        <span className={text.meta}>
          {c.semester} · {c.students} students · archived {formatRelative(c.archivedAt)}
        </span>
      </span>
      {c.role === 'TEACHER' && (
        <Button
          variant="outline"
          size="sm"
          disabled={restore.isPending}
          onClick={() =>
            restore.mutate(
              { status: 'DRAFT' },
              {
                onSuccess: () => toast.success(`${c.code} restored as a draft`),
                onError: (e) => toast.error(actionError(e)),
              },
            )
          }
        >
          <ArchiveRestore aria-hidden /> Restore
        </Button>
      )}
    </li>
  );
}

function ClassRow({ c }: { c: TeacherClassItem }) {
  const threshold = useThreshold();
  const scheme = ASSESSMENT_SCHEMES[c.kind];
  const stats: { label: string; value: ReactNode }[] = [
    { label: 'Students', value: c.students },
    { label: 'Modules', value: c.modules },
    {
      label: 'To review',
      value: <span className={cn(c.toReview > 0 && 'text-info')}>{c.toReview}</span>,
    },
    {
      label: 'At risk',
      value: <span className={cn(c.atRisk > 0 && 'text-danger')}>{c.atRisk}</span>,
    },
  ];
  return (
    <li>
      <Card className="group relative overflow-hidden">
        <Link
          to="/classes/$courseId"
          params={{ courseId: c.id }}
          className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-[minmax(16rem,1.3fr)_2fr_auto] lg:items-center"
        >
          <span className={cn('relative min-w-0 overflow-hidden rounded-tile p-5', tintBg[c.tint])}>
            <span
              className={cn(
                'absolute -right-6 -top-10 size-28 rounded-full opacity-40',
                tintSolid[c.tint],
              )}
              aria-hidden
            />
            <span className="relative block">
              <span className={cn(text.overline, 'text-current opacity-80')}>
                {c.code} · {scheme.label} · {scheme.total} marks
              </span>
              <span className={cn(text.heading, 'mt-1 block text-ink')}>{c.title}</span>
              <span className="mt-2 flex flex-wrap items-center gap-2 text-md text-ink">
                {c.semester}
                {c.status === 'DRAFT' && (
                  <Badge tone="warning">Draft · students can't see it</Badge>
                )}
                {c.role === 'ASSISTANT' && <Badge tone="neutral">Assistant</Badge>}
              </span>
            </span>
          </span>
          <span className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[1.6fr_repeat(4,auto)] sm:items-end">
            <span className="col-span-2 sm:col-span-1">
              <span className={cn(text.label, 'mb-2 block')}>
                Attendance · {c.sessionsTaken} sessions taken
              </span>
              <Meter pct={c.attendancePct} threshold={threshold} label={`${c.code} attendance`} />
            </span>
            {stats.map((s) => (
              <span key={s.label}>
                <span className={cn(text.label, 'mb-2 block')}>{s.label}</span>
                <span className="text-2xl font-semibold tabular">{s.value}</span>
              </span>
            ))}
          </span>
          <span className="flex items-center justify-between gap-4 border-t border-line-soft pt-4 lg:flex-col lg:items-end lg:border-0 lg:pt-0">
            <span className={cn(text.meta, 'lg:text-right')}>
              {c.nextSession ? (
                <>
                  Next:{' '}
                  {formatDate(c.nextSession.startsAt, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                  <br className="max-lg:hidden" /> {sessionTime(c.nextSession)}
                </>
              ) : (
                'No sessions scheduled'
              )}
            </span>
            <span className="grid size-10 place-items-center rounded-full bg-shell transition-transform group-hover:translate-x-0.5">
              <ChevronRight className="size-5" aria-hidden />
            </span>
          </span>
        </Link>
      </Card>
    </li>
  );
}
