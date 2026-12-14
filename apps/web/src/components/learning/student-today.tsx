import type { DueItem, SessionItem, TodayResponse } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck2,
  CalendarClock,
  Coffee,
  Megaphone,
  MessageSquareQuote,
  Sparkles,
  Target,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { PageHeader } from '@/components/shell/page-header';
import { LogoMark } from '@/components/logo';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { ProgressRing } from '@/components/ui/progress-ring';
import { QueryView } from '@/components/ui/query-view';
import { PathLink } from '@/components/ui/path-link';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { layout, surface, text, tintSolid } from '@/design/system';
import { useMe } from '@/lib/auth-context';
import { formatDate, formatTime, formatTimeRange, greeting } from '@/lib/dates';
import { studentQueries } from '@/lib/student';
import { cn, formatRelative } from '@/lib/utils';
import { useTutor } from '@/components/tutor/tutor-context';
import { LiveExams } from '@/components/exams/live-exams';
import { activityLook } from './activity-meta';
import { CourseCard } from './course-card';
import { CourseTag } from './course-tag';
import { DueChip } from './due-chip';
import { Count } from '@/components/ui/count';

export function StudentToday() {
  const me = useMe();
  const q = useQuery(studentQueries.today());
  const first = me.user.fullName.split(' ')[0];
  const today = formatDate(new Date().toISOString(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <>
      <PageHeader title={`Hello, ${first}!`} subtitle={`${greeting()}. It's ${today}.`} />
      <LiveExams />
      <QueryView query={q} skeleton={<TodaySkeleton />}>
        {(d) => <TodayBody d={d} />}
      </QueryView>
    </>
  );
}

function TodaySkeleton() {
  return (
    <div className={cn('grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <Skeleton className="h-64 rounded-card lg:col-span-8" />
      <Skeleton className="h-64 rounded-card lg:col-span-4" />
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-40 rounded-card lg:col-span-4" />
      ))}
    </div>
  );
}

function TodayBody({ d }: { d: TodayResponse }) {
  const att = d.stats.attendancePct;
  const below = att != null && att < d.stats.attendanceThreshold;
  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <ContinueCard d={d} />

      <Card
        tilt="right"
        className="flex flex-col items-center justify-center p-6 text-center lg:col-span-4"
      >
        <ProgressRing
          value={att ?? 0}
          size={148}
          stroke={13}
          tone={below ? 'danger' : 'accent'}
          label={att == null ? 'No attendance yet' : `Attendance ${att}%`}
        >
          <div>
            <span className="block text-6xl font-semibold tabular">
              {att == null ? '—' : <Count value={att} />}
            </span>
            <span className={text.meta}>{att == null ? 'no classes yet' : 'percent'}</span>
          </div>
        </ProgressRing>
        <p className={cn(text.heading, 'mt-4')}>Attendance</p>
        <p className={cn(text.caption, 'mt-1')}>
          {att == null
            ? 'Your attendance appears after the first class.'
            : below
              ? `Below the ${d.stats.attendanceThreshold}% you need. Attend the next classes.`
              : `Above the ${d.stats.attendanceThreshold}% you need. Keep it up.`}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link to="/attendance">See by course</Link>
        </Button>
      </Card>

      <StatCard
        className="lg:col-span-4"
        icon={Target}
        tone="sand"
        label="Due this week"
        value={<Count value={d.stats.dueThisWeek} />}
        caption={d.stats.dueThisWeek === 1 ? 'piece of work' : 'pieces of work'}
        to="/assignments"
        linkLabel="See all assignments"
      />
      <StatCard
        className="lg:col-span-4"
        icon={BadgeCheck}
        tone="sage"
        label="Experiments verified"
        value={
          <>
            <Count value={d.stats.labsVerified} />
            <span className="text-3xl text-ink-muted">/{d.stats.labsTotal}</span>
          </>
        }
        caption="code reviewed and verified"
        to="/lab"
        linkLabel="Open the lab"
      />
      <StatCard
        className="lg:col-span-4"
        icon={Sparkles}
        tone="lavender"
        label="Average mark"
        value={d.stats.averagePct == null ? '—' : <Count value={d.stats.averagePct} suffix="%" />}
        caption={d.stats.averagePct == null ? 'no marks released yet' : 'of released marks'}
        to="/reports"
        linkLabel="See your performance"
      />

      <Card className="lg:col-span-8">
        <CardHeader
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/assignments">
                All work <ArrowRight aria-hidden />
              </Link>
            </Button>
          }
        >
          <CardTitle>Coming up</CardTitle>
          <CardDescription>Assignments and experiments due in the next two weeks</CardDescription>
        </CardHeader>
        <CardContent>
          {d.due.length ? (
            <ul className="stagger-inner -mx-2">
              {d.due.slice(0, 6).map((item) => (
                <DueRow key={item.id} item={item} />
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={CalendarCheck2}
              title="Nothing due"
              description="You're all caught up for the next two weeks."
            />
          )}
        </CardContent>
      </Card>

      <ScheduleCard sessions={d.schedule} />

      <section className="lg:col-span-12" aria-labelledby="courses-heading">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 id="courses-heading" className={text.title}>
              Your courses
            </h2>
            <p className={text.caption}>This semester · {d.courses.length} courses</p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link to="/courses">
              All courses <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
        <div
          className={cn('stagger-inner grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4', layout.gap)}
        >
          {d.courses.slice(0, 4).map((c, i) => (
            <CourseCard
              key={c.id}
              course={c}
              tilt={i === 1 ? 'left' : i === 2 ? 'right' : undefined}
            />
          ))}
        </div>
      </section>

      <Card className="lg:col-span-7">
        <CardHeader>
          <CardTitle>Recent feedback</CardTitle>
          <CardDescription>Marks and comments from your teachers</CardDescription>
        </CardHeader>
        <CardContent>
          {d.feedback.length ? (
            <ul className="space-y-3">
              {d.feedback.map((f) => (
                <li key={f.id}>
                  <PathLink to={f.link} className={cn(surface.row, 'flex gap-4 p-3')}>
                    <IconTile
                      icon={f.status === 'Correction required' ? MessageSquareQuote : BadgeCheck}
                      tone={f.status === 'Correction required' ? 'clay' : 'sage'}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn(text.bodyStrong, 'truncate')}>{f.title}</span>
                        <StatusBadge status={f.status} />
                      </div>
                      {f.comment && (
                        <p className={cn(text.caption, 'mt-1 line-clamp-2')}>“{f.comment}”</p>
                      )}
                      <p className={cn(text.meta, 'mt-1')}>
                        {f.course.title} · {formatRelative(f.at)}
                      </p>
                    </div>
                    {f.score != null && (
                      <span className="shrink-0 text-2xl font-semibold tabular">
                        {f.score}
                        <span className="text-md text-ink-muted">/{f.maxMarks}</span>
                      </span>
                    )}
                  </PathLink>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={MessageSquareQuote}
              description="Feedback appears here once a teacher reviews your work."
            />
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle>Announcements</CardTitle>
          <CardDescription>From your courses</CardDescription>
        </CardHeader>
        <CardContent>
          {d.announcements.length ? (
            <ul className="space-y-4">
              {d.announcements.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <IconTile icon={Megaphone} tone="blue" size="sm" />
                  <div className="min-w-0">
                    <p className={text.bodyStrong}>{a.title}</p>
                    <p className={cn(text.caption, 'mt-0.5 line-clamp-2')}>{a.body}</p>
                    <p className={cn(text.meta, 'mt-1 flex items-center gap-2')}>
                      <CourseTag course={a.course} /> {a.author.fullName} ·{' '}
                      {formatRelative(a.publishedAt)}
                      {a.editedAt && ' · edited'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact icon={Megaphone} description="No announcements yet." />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** The hero: what to do next, on the green stage. */
function ContinueCard({ d }: { d: TodayResponse }) {
  const tutor = useTutor();
  const c = d.continueWith;
  const look = c ? activityLook(c.kind) : null;
  return (
    <div className="stage-bg relative isolate overflow-hidden rounded-card p-7 text-on-stage lg:col-span-8 lg:p-9">
      <LogoMark
        idle
        className="absolute -bottom-24 -right-16 -z-10 size-80 text-on-stage opacity-10"
      />
      <span className="inline-flex h-8 items-center gap-2 rounded-full border border-on-stage/25 px-3.5 text-sm font-medium">
        <span className="size-2 animate-pulse rounded-full bg-data-sage" />
        {c ? 'Pick up where you left off' : 'All caught up'}
      </span>
      {c && look ? (
        <>
          <p className={cn(text.overline, 'mt-6 text-on-stage/70')}>
            {look.label} · {c.course.title}
          </p>
          <h2 className="mt-2 max-w-xl text-5xl font-semibold tracking-[-0.02em]">{c.title}</h2>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <span data-magnetic="">
              <Button asChild size="lg" className="bg-on-stage text-stage-lo hover:bg-knob">
                <PathLink to={c.link}>
                  Continue <ArrowRight aria-hidden />
                </PathLink>
              </Button>
            </span>
            {d.due[0] && (
              <span className="text-md text-on-stage/80">
                Next deadline: <span className="font-semibold text-on-stage">{d.due[0].title}</span>
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          <h2 className="mt-6 max-w-xl text-5xl font-semibold tracking-[-0.02em]">
            Nothing waiting for you.
          </h2>
          <p className="mt-3 max-w-md text-xl text-on-stage/80">
            Explore your courses or practise with the AI tutor's viva questions.
          </p>
          <Button
            size="lg"
            className="mt-8 bg-on-stage text-stage-lo hover:bg-knob"
            onClick={() => tutor.send('Practise a viva')}
          >
            Practise <ArrowRight aria-hidden />
          </Button>
        </>
      )}
    </div>
  );
}

function DueRow({ item }: { item: DueItem }) {
  const look = activityLook(item.kind);
  return (
    <li>
      <PathLink to={item.link} className={cn(surface.row, 'flex items-center gap-4 p-3')}>
        <IconTile icon={look.icon} tone={look.tone} size="sm" />
        <div className="min-w-0 flex-1">
          <p className={cn(text.bodyStrong, 'truncate')}>{item.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <CourseTag course={item.course} />
            <DueChip dueAt={item.dueAt} />
          </div>
        </div>
        <StatusBadge status={item.status} className="hidden sm:inline-flex" />
      </PathLink>
    </li>
  );
}

/** Today's classes on a small timeline, with a "now" marker. */
function ScheduleCard({ sessions }: { sessions: SessionItem[] }) {
  const now = Date.now();
  return (
    <Card tilt="left" className="lg:col-span-4">
      <CardHeader>
        <CardTitle>Today's classes</CardTitle>
        <CardDescription>
          {sessions.length
            ? `${sessions.length} ${sessions.length === 1 ? 'class' : 'classes'}`
            : 'No classes'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sessions.length ? (
          <ol className="relative space-y-3 before:absolute before:bottom-3 before:left-[27px] before:top-3 before:w-px before:bg-line-soft">
            {sessions.map((s, i) => {
              const live = now >= Date.parse(s.startsAt) && now <= Date.parse(s.endsAt);
              const past = now > Date.parse(s.endsAt);
              return (
                <li
                  key={s.id}
                  className={cn('relative flex gap-4', past && 'opacity-55')}
                  style={{ '--i': i } as CSSProperties}
                >
                  <span
                    className={cn(
                      'relative z-10 grid size-14 shrink-0 place-items-center rounded-full text-sm font-semibold tabular',
                      live ? 'bg-primary text-primary-foreground' : 'bg-shell text-ink',
                    )}
                  >
                    {formatTime(s.startsAt).replace(/\s?[ap]m$/i, '')}
                  </span>
                  <div
                    className={cn(
                      'min-w-0 flex-1 rounded-tile p-3',
                      live ? 'bg-accent-soft' : 'bg-shell/50',
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className={cn('size-2 rounded-full', tintSolid[s.course.tint])} />
                      <span className={cn(text.bodyStrong, 'truncate')}>{s.course.title}</span>
                    </div>
                    <p className={cn(text.meta, 'mt-0.5')}>
                      {s.kind === 'LAB' ? 'Lab' : s.kind === 'TUTORIAL' ? 'Tutorial' : 'Lecture'} ·{' '}
                      {s.room} · {formatTimeRange(s.startsAt, s.endsAt)}
                    </p>
                    {live && (
                      <p className="mt-1 text-sm font-semibold text-accent-deep">Happening now</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState
            compact
            icon={Coffee}
            title="A free day"
            description="No lectures or labs today."
          />
        )}
        <Button asChild variant="outline" className="mt-4 w-full">
          <Link to="/calendar">
            <CalendarClock aria-hidden /> Open calendar
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
