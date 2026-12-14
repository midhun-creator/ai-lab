import type { TeacherOverview as Overview, TeacherSessionItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarOff,
  ClipboardCheck,
  FileCode2,
  FilePlus2,
  FlaskConical,
  Inbox,
  ListChecks,
  Megaphone,
  Send,
  type LucideIcon,
} from 'lucide-react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { ProgressBar } from '@/components/ui/progress-bar';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, table, text, type Tint } from '@/design/system';
import { useMe } from '@/lib/auth-context';
import { formatDate, formatDue, greeting } from '@/lib/dates';
import { teacherQueries } from '@/lib/teacher';
import { cn, formatRelative } from '@/lib/utils';
import { Meter, SESSION_KIND, SessionAction, sessionTime } from './parts';

/**
 * The teacher's overview: a control room, not a learning feed. First what needs acting on
 * (counts that link straight to the work), then today's sessions as a timeline with the
 * attendance action, the health of every class in one table, and on the side what is due
 * and what just came in.
 */
export function TeacherOverview() {
  const me = useMe();
  const q = useQuery(teacherQueries.overview());
  const first = me.user.fullName.split(' ')[0];
  const date = formatDate(new Date().toISOString(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const students = q.data?.classes.reduce((n, c) => n + c.students, 0);
  return (
    <>
      <PageHeader
        title={`${greeting()}, ${first}`}
        subtitle={
          q.data
            ? `${date} · ${q.data.classes.length} ${q.data.classes.length === 1 ? 'course' : 'courses'} · ${students} students`
            : date
        }
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            <Skeleton className="h-12 w-[28rem] max-w-full rounded-full" />
            <div className={cn('grid grid-cols-2 lg:grid-cols-5', layout.gap)}>
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-32 rounded-card" />
              ))}
            </div>
            <Skeleton className="h-96 rounded-card" />
          </div>
        }
      >
        {(o) => <Body o={o} />}
      </QueryView>
    </>
  );
}

function Body({ o }: { o: Overview }) {
  const next = [...o.today, ...o.attendanceDue].find(
    (s) => !s.takenAt && new Date(s.startsAt).getTime() - 15 * 60e3 <= Date.now(),
  );
  return (
    <div className={cn('stagger', layout.stack)}>
      <QuickActions takeNext={next} />
      <AttentionStrip o={o} />
      <div className={cn('grid grid-cols-1 items-start xl:grid-cols-12', layout.gap)}>
        <div className={cn('xl:col-span-8', layout.stack)}>
          <TodayTimeline o={o} />
          <ClassHealth o={o} />
        </div>
        <div className={cn('xl:col-span-4', layout.stack)}>
          <DueSoon o={o} />
          <LiveActivity o={o} />
        </div>
      </div>
    </div>
  );
}

/** The four things a teacher starts most often, one click away. */
function QuickActions({ takeNext }: { takeNext?: TeacherSessionItem }) {
  return (
    <div className="flex flex-wrap gap-2.5" role="toolbar" aria-label="Quick actions">
      {takeNext ? (
        <Button asChild>
          <Link to="/register/$sessionId" params={{ sessionId: takeNext.id }}>
            <ListChecks aria-hidden /> Take attendance · {takeNext.course.code}
          </Link>
        </Button>
      ) : (
        <Button asChild variant="outline">
          <Link to="/register">
            <ListChecks aria-hidden /> Register
          </Link>
        </Button>
      )}
      <Button asChild variant="outline">
        <Link to="/assignments/new">
          <FilePlus2 aria-hidden /> New assignment
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link to="/review">
          <ClipboardCheck aria-hidden /> Open review
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link to="/classes">
          <Megaphone aria-hidden /> Post to a course
        </Link>
      </Button>
    </div>
  );
}

function AttentionStrip({ o }: { o: Overview }) {
  const tiles: {
    label: string;
    value: number;
    icon: LucideIcon;
    tone: Tint;
    to: string;
    search?: Record<string, string>;
    hint: string;
  }[] = [
    {
      label: 'To grade',
      value: o.counts.toGrade,
      icon: Inbox,
      tone: 'blue',
      to: '/review',
      hint: 'Assignment submissions',
    },
    {
      label: 'Code to review',
      value: o.counts.toVerify,
      icon: FileCode2,
      tone: 'lavender',
      to: '/review',
      search: { tab: 'lab' },
      hint: 'Lab code waiting',
    },
    {
      label: 'Ready to release',
      value: o.counts.toRelease,
      icon: Send,
      tone: 'sage',
      to: '/review',
      hint: 'Graded, hidden from students',
    },
    {
      label: 'Attendance to take',
      value: o.counts.attendanceDue,
      icon: ListChecks,
      tone: 'sand',
      to: '/register',
      hint: 'Sessions not marked',
    },
    {
      label: 'Students at risk',
      value: o.counts.atRisk,
      icon: AlertTriangle,
      tone: 'clay',
      to: '/students',
      hint: `Below ${o.threshold}% or missing work`,
    },
  ];
  return (
    <section
      aria-label="Needs your attention"
      className={cn('grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5', layout.gap)}
    >
      {tiles.map((t) => (
        <Link
          key={t.label}
          to={t.to}
          search={t.search}
          className={cn(
            surface.card,
            'group flex flex-col gap-4 p-5 transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover',
            t.value === 0 && 'opacity-70',
          )}
        >
          <span className="flex items-center justify-between">
            <IconTile icon={t.icon} tone={t.tone} size="sm" />
            <ArrowUpRight
              className="size-4 text-ink-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              aria-hidden
            />
          </span>
          <span>
            <span className="block text-4xl font-semibold tracking-[-0.02em] tabular">
              {t.value}
            </span>
            <span className={cn(text.bodyStrong, 'mt-1 block')}>{t.label}</span>
            <span className={cn(text.meta, 'block truncate')}>{t.hint}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}

/** Today's sessions on a time rail; earlier ones still waiting for attendance below. */
function TodayTimeline({ o }: { o: Overview }) {
  const now = Date.now();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Today</CardTitle>
      </CardHeader>
      <CardContent>
        {o.today.length ? (
          <ol className="relative">
            {o.today.map((s, i) => {
              const live =
                new Date(s.startsAt).getTime() <= now && new Date(s.endsAt).getTime() > now;
              const past = new Date(s.endsAt).getTime() <= now;
              return (
                <li key={s.id} className="relative flex gap-4 pb-5 last:pb-0">
                  {i < o.today.length - 1 && (
                    <span
                      className="absolute bottom-0 left-[5.25rem] top-5 w-px bg-line-soft"
                      aria-hidden
                    />
                  )}
                  <span
                    className={cn(
                      'w-[4.5rem] shrink-0 pt-1 text-right text-md font-semibold tabular',
                      past && 'text-ink-muted',
                    )}
                  >
                    {sessionTime(s).split(' – ')[0]}
                  </span>
                  <span
                    className={cn(
                      'relative mt-2 size-2.5 shrink-0 rounded-full ring-4 ring-surface',
                      live ? 'bg-success' : past ? 'bg-ink-faint' : 'bg-accent',
                    )}
                    aria-hidden
                  />
                  <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <CourseTag course={s.course} />
                        <span className={text.bodyStrong}>{s.title || SESSION_KIND[s.kind]}</span>
                        {live && <Badge tone="success">Now</Badge>}
                      </span>
                      <span className={cn(text.meta, 'mt-1 block')}>
                        {sessionTime(s)} · {SESSION_KIND[s.kind]}
                        {s.room && ` · ${s.room}`} · {s.enrolled} students
                      </span>
                    </span>
                    <SessionAction s={s} />
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState
            compact
            icon={CalendarOff}
            title="No sessions today"
            description="Your next sessions are on the Schedule."
          />
        )}
        {o.attendanceDue.length > 0 && (
          <div className="mt-6 border-t border-line-soft pt-5">
            <p className={text.overline}>Earlier, attendance not taken</p>
            <ul className="mt-3 space-y-2">
              {o.attendanceDue.map((s) => (
                <li
                  key={s.id}
                  className={cn(
                    surface.wellRow,
                    'flex flex-wrap items-center justify-between gap-3 px-4 py-2.5',
                  )}
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <CourseTag course={s.course} />
                    <span className={text.meta}>
                      {formatDate(s.startsAt, { weekday: 'short', day: 'numeric', month: 'short' })}{' '}
                      · {sessionTime(s)} · {SESSION_KIND[s.kind]}
                    </span>
                  </span>
                  <SessionAction s={s} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Every class in one table: size, attendance, work waiting, who needs attention, what's next. */
function ClassHealth({ o }: { o: Overview }) {
  return (
    <Card>
      <CardHeader
        className="items-center"
        action={
          <>
            <Link to="/classes" className={cn(text.meta, 'hover:text-ink')}>
              All courses
            </Link>
          </>
        }
      >
        <CardTitle>Course health</CardTitle>
      </CardHeader>
      <CardContent>
        <div className={table.frame}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={table.th}>Class</th>
                <th className={table.th}>Attendance</th>
                <th className={cn(table.th, 'text-right')}>To review</th>
                <th className={cn(table.th, 'text-right')}>At risk</th>
                <th className={table.th}>Next session</th>
              </tr>
            </thead>
            <tbody>
              {o.classes.map((c) => (
                <tr key={c.id} className={cn(table.row, 'group')}>
                  <td className={table.td}>
                    <Link
                      to="/classes/$courseId"
                      params={{ courseId: c.id }}
                      className="flex min-w-40 flex-col gap-1 group-hover:underline"
                    >
                      <span className={text.bodyStrong}>{c.title}</span>
                      <span className="flex items-center gap-2">
                        <CourseTag course={c} />
                        <span className={text.meta}>{c.students} students</span>
                        {c.role === 'ASSISTANT' && <Badge tone="neutral">Assistant</Badge>}
                      </span>
                    </Link>
                  </td>
                  <td className={table.td}>
                    <Meter
                      pct={c.attendancePct}
                      threshold={o.threshold}
                      label={`${c.code} attendance`}
                    />
                  </td>
                  <td
                    className={cn(
                      table.td,
                      'text-right tabular',
                      c.toReview > 0 && 'font-semibold',
                    )}
                  >
                    {c.toReview}
                  </td>
                  <td
                    className={cn(
                      table.td,
                      'text-right tabular',
                      c.atRisk > 0 && 'font-semibold text-danger',
                    )}
                  >
                    {c.atRisk}
                  </td>
                  <td className={cn(table.td, 'whitespace-nowrap')}>
                    {c.nextSession ? (
                      <span className={text.meta}>
                        {formatDate(c.nextSession.startsAt, {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                        })}{' '}
                        · {sessionTime(c.nextSession).split(' – ')[0]}
                      </span>
                    ) : (
                      <span className={text.meta}>None scheduled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function DueSoon({ o }: { o: Overview }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Due soon</CardTitle>
      </CardHeader>
      <CardContent>
        {o.deadlines.length ? (
          <ul className="space-y-4">
            {o.deadlines.slice(0, 6).map((d) => {
              const pct = d.enrolled ? Math.round((d.submitted / d.enrolled) * 100) : 0;
              return (
                <li key={d.id}>
                  <span className="flex items-start gap-3">
                    <IconTile
                      icon={d.kind === 'EXPERIMENT' ? FlaskConical : FilePlus2}
                      tone={d.kind === 'EXPERIMENT' ? 'lavender' : 'sand'}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn(text.bodyStrong, 'block truncate')}>{d.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2">
                        <CourseTag course={d.course} />
                        <span className={text.meta}>{formatDue(d.dueAt)}</span>
                      </span>
                      <span className="mt-2 flex items-center gap-2.5">
                        <ProgressBar
                          value={pct}
                          label={`${d.title}: ${d.submitted} of ${d.enrolled} submitted`}
                          className="flex-1"
                        />
                        <span className={cn(text.meta, 'tabular')}>
                          {d.submitted}/{d.enrolled}
                        </span>
                      </span>
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={text.caption}>Nothing due in the next two weeks.</p>
        )}
      </CardContent>
    </Card>
  );
}

function LiveActivity({ o }: { o: Overview }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Just handed in</CardTitle>
      </CardHeader>
      <CardContent>
        {o.activity.length ? (
          <ul className="-mx-2 space-y-1">
            {o.activity.slice(0, 8).map((e) => (
              <li key={e.id}>
                <Link to={e.link} className={cn(surface.row, 'flex items-start gap-3 p-2')}>
                  <UserAvatar name={e.student.fullName} className="size-9" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-md">
                      <span className="font-semibold">{e.student.fullName}</span>{' '}
                      {e.kind === 'LAB_CODE' ? 'sent code for' : 'submitted'} {e.title}
                    </span>
                    <span className={cn(text.meta, 'flex items-center gap-2')}>
                      {e.course.code} · {formatRelative(e.at)}
                      {e.late && <Badge tone="warning">Late</Badge>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={text.caption}>Submissions from your courses will appear here.</p>
        )}
      </CardContent>
    </Card>
  );
}
