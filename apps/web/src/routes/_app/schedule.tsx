import type { DeadlineItem, TeacherSessionItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, FlaskConical, PenLine } from 'lucide-react';
import { useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { SESSION_KIND, SessionAction, sessionTime } from '@/components/teaching/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDate, formatTime } from '@/lib/dates';
import { teacherQueries } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/schedule')({
  component: SchedulePage,
});

const DAY = 864e5;

function mondayOf(d: Date) {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** A teaching week, day by day: sessions with their register and the deadlines that fall on each day. */
function SchedulePage() {
  const [week, setWeek] = useState(() => mondayOf(new Date()).getTime());
  const from = new Date(week);
  const to = new Date(week + 7 * DAY);
  const q = useQuery(teacherQueries.schedule(from.toISOString(), to.toISOString()));
  const thisWeek = week === mondayOf(new Date()).getTime();
  const label = `${formatDate(from.toISOString(), { day: 'numeric', month: 'short' })} – ${formatDate(new Date(to.getTime() - DAY).toISOString(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const shift = (n: number) => {
    const d = new Date(week);
    d.setDate(d.getDate() + 7 * n);
    setWeek(d.getTime());
  };
  return (
    <>
      <PageHeader title="Schedule" subtitle="Your teaching week across all courses" />
      <div className={layout.stack}>
        <div className="flex flex-wrap items-center gap-3">
          <div className={cn(surface.pill, 'inline-flex items-center gap-1 p-1')}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous week"
              onClick={() => shift(-1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span
              className="min-w-48 px-2 text-center text-md font-semibold tabular"
              aria-live="polite"
            >
              {label}
            </span>
            <Button variant="ghost" size="icon-sm" aria-label="Next week" onClick={() => shift(1)}>
              <ChevronRight aria-hidden />
            </Button>
          </div>
          {!thisWeek && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWeek(mondayOf(new Date()).getTime())}
            >
              This week
            </Button>
          )}
          {q.data && (
            <p className={cn(text.meta, 'ml-auto')}>
              {q.data.sessions.length} sessions · {q.data.deadlines.length} deadlines
            </p>
          )}
        </div>
        <QueryView query={q} skeleton={<Skeleton className="h-[560px] rounded-card" />}>
          {(s) => (
            <ol className={cn('stagger', layout.stack)}>
              {Array.from({ length: 7 }, (_, i) => {
                const day = new Date(week);
                day.setDate(day.getDate() + i);
                return (
                  <Day
                    key={i}
                    day={day}
                    sessions={s.sessions.filter((x) => sameDay(new Date(x.startsAt), day))}
                    deadlines={s.deadlines.filter((x) => sameDay(new Date(x.dueAt), day))}
                  />
                );
              })}
            </ol>
          )}
        </QueryView>
      </div>
    </>
  );
}

function Day({
  day,
  sessions,
  deadlines,
}: {
  day: Date;
  sessions: TeacherSessionItem[];
  deadlines: DeadlineItem[];
}) {
  const today = sameDay(day, new Date());
  const empty = !sessions.length && !deadlines.length;
  const iso = day.toISOString();
  return (
    <li>
      <Card
        className={cn(
          'grid grid-cols-[4.5rem_1fr] gap-4 p-4 sm:gap-6 sm:p-5',
          empty && 'bg-transparent shadow-none',
        )}
      >
        <div className="text-center">
          <p className={cn(text.overline, today && 'text-accent-deep')}>
            {formatDate(iso, { weekday: 'short' })}
          </p>
          <p
            className={cn(
              'mx-auto mt-1 grid size-11 place-items-center rounded-full text-xl font-semibold tabular',
              today && 'bg-primary text-primary-foreground',
            )}
          >
            {formatDate(iso, { day: 'numeric' })}
          </p>
        </div>
        {empty ? (
          <p className={cn(text.caption, 'self-center')}>No classes</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {sessions.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="flex min-w-0 items-center gap-4">
                  <span className="w-40 shrink-0 whitespace-nowrap text-md font-semibold tabular">
                    {sessionTime(s)}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <CourseTag course={s.course} />
                      <span className={text.bodyStrong}>{s.title || SESSION_KIND[s.kind]}</span>
                    </span>
                    <span className={text.meta}>
                      {SESSION_KIND[s.kind]}
                      {s.room && ` · ${s.room}`} · {s.enrolled} students
                    </span>
                  </span>
                </span>
                <SessionAction s={s} />
              </li>
            ))}
            {deadlines.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="flex min-w-0 items-center gap-4">
                  <span className="w-40 shrink-0 whitespace-nowrap text-md text-ink-muted tabular">
                    Due {formatTime(d.dueAt)}
                  </span>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <IconTile
                      icon={d.kind === 'EXPERIMENT' ? FlaskConical : PenLine}
                      tone={d.kind === 'EXPERIMENT' ? 'sage' : 'sand'}
                      size="sm"
                    />
                    <span className="min-w-0">
                      <span className={cn(text.bodyStrong, 'block truncate')}>{d.title}</span>
                      <span className="flex items-center gap-2">
                        <CourseTag course={d.course} />
                        <span className={text.meta}>
                          {d.submitted}/{d.enrolled} handed in
                        </span>
                      </span>
                    </span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </li>
  );
}
