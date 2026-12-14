import type { CalendarEvent, CalendarEventType } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PathLink } from '@/components/ui/path-link';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDate, formatTime, formatTimeRange } from '@/lib/dates';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/calendar')({
  component: CalendarPage,
});

/** One colour per event type (legend, dots and list markers). */
const TYPE: Record<CalendarEventType, { label: string; dot: string }> = {
  lecture: { label: 'Lecture', dot: 'bg-data-blue' },
  lab: { label: 'Lab', dot: 'bg-data-sage' },
  tutorial: { label: 'Tutorial', dot: 'bg-data-lavender' },
  assignment: { label: 'Assignment due', dot: 'bg-data-sand' },
  experiment: { label: 'Experiment due', dot: 'bg-data-clay' },
  module: { label: 'Module opens', dot: 'bg-accent' },
  exam: { label: 'Exam', dot: 'bg-danger' },
};

function thisMonth() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** The six-week grid shown for a month, Monday first. The loader asks for the same range. */
function monthGrid(month: Date) {
  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(start.getDate() + 42);
  return { start, end };
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function CalendarPage() {
  const [cursor, setCursor] = useState(thisMonth);
  const [selected, setSelected] = useState(() => new Date());
  const { start: gridStart, end: gridEnd } = monthGrid(cursor);
  const q = useQuery(studentQueries.calendar(gridStart.toISOString(), gridEnd.toISOString()));

  const move = (n: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));
  const today = new Date();

  return (
    <>
      <PageHeader title="Calendar" subtitle="Classes, deadlines, exams and module openings in one view" />
      <QueryView query={q} skeleton={<Skeleton className="h-[560px] rounded-card" />}>
        {(events) => (
          <Body
            events={events}
            cursor={cursor}
            gridStart={gridStart}
            selected={selected}
            onSelect={setSelected}
            onMove={move}
            onToday={() => {
              setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
              setSelected(today);
            }}
          />
        )}
      </QueryView>
    </>
  );
}

function Body({
  events,
  cursor,
  gridStart,
  selected,
  onSelect,
  onMove,
  onToday,
}: {
  events: CalendarEvent[];
  cursor: Date;
  gridStart: Date;
  selected: Date;
  onSelect: (d: Date) => void;
  onMove: (n: number) => void;
  onToday: () => void;
}) {
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const e of events) {
      const k = dayKey(new Date(e.startsAt));
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  }, [events]);
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    return d;
  });
  const todayKey = dayKey(new Date());
  const selectedEvents = byDay.get(dayKey(selected)) ?? [];
  const upcoming = events
    .filter(
      (e) =>
        Date.parse(e.startsAt) > Date.now() &&
        ['assignment', 'experiment', 'module', 'exam'].includes(e.type),
    )
    .slice(0, 6);

  return (
    <div className={cn('stagger grid grid-cols-1 xl:grid-cols-12', layout.gap)}>
      <Card className="p-5 sm:p-6 xl:col-span-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className={text.title}>
            {formatDate(cursor.toISOString(), { month: 'long', year: 'numeric' })}
          </h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onToday}>
              Today
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => onMove(-1)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => onMove(1)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center" role="grid" aria-label="Month">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className={cn(text.overline, 'pb-2')} role="columnheader">
              {d}
            </div>
          ))}
          {days.map((d) => {
            const k = dayKey(d);
            const evs = byDay.get(k) ?? [];
            const inMonth = d.getMonth() === cursor.getMonth();
            const isSel = k === dayKey(selected);
            const isToday = k === todayKey;
            const deadlines = evs.filter(
              (e) => e.type === 'assignment' || e.type === 'experiment',
            ).length;
            return (
              <button
                key={k}
                type="button"
                role="gridcell"
                aria-selected={isSel}
                aria-label={`${formatDate(d.toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}, ${evs.length} events`}
                onClick={() => onSelect(d)}
                className={cn(
                  'group flex aspect-square min-h-14 flex-col items-center justify-between rounded-tile p-1.5 transition-colors duration-[var(--dur-micro)] sm:aspect-auto sm:h-24 sm:items-start sm:p-2.5',
                  isSel ? 'bg-primary text-primary-foreground' : 'hover:bg-surface-hover',
                  !inMonth && !isSel && 'opacity-40',
                )}
              >
                <span
                  className={cn(
                    'grid size-7 place-items-center rounded-full text-md font-semibold tabular',
                    isToday && !isSel && 'bg-accent text-primary-foreground',
                  )}
                >
                  {d.getDate()}
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  {evs.slice(0, 4).map((e) => (
                    <span key={e.id} className={cn('size-1.5 rounded-full', TYPE[e.type].dot)} />
                  ))}
                  {deadlines > 0 && (
                    <span
                      className={cn(
                        'ml-0.5 hidden rounded-full px-1.5 text-[length:var(--text-xs)] font-semibold sm:inline',
                        isSel
                          ? 'bg-primary-foreground/20'
                          : 'bg-data-sand-soft text-data-sand-deep',
                      )}
                    >
                      {deadlines} due
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-line-soft pt-4">
          {Object.values(TYPE).map((t) => (
            <span key={t.label} className={cn(text.meta, 'inline-flex items-center gap-2')}>
              <span className={cn('size-2 rounded-full', t.dot)} /> {t.label}
            </span>
          ))}
        </div>
      </Card>

      <div className={cn('xl:col-span-4', layout.stack)}>
        <Card tilt="right" className="p-6">
          <p className={text.overline}>{formatDate(selected.toISOString(), { weekday: 'long' })}</p>
          <p className={text.title}>
            {formatDate(selected.toISOString(), { day: 'numeric', month: 'long' })}
          </p>
          <div className="mt-4">
            {selectedEvents.length ? (
              <ul className="space-y-2">
                {selectedEvents.map((e) => (
                  <EventRow key={e.id} e={e} />
                ))}
              </ul>
            ) : (
              <EmptyState compact icon={CalendarDays} description="Nothing on this day." />
            )}
          </div>
        </Card>
        <Card className="p-6">
          <p className={text.heading}>Next deadlines</p>
          <ul className="mt-3 space-y-2">
            {upcoming.length ? (
              upcoming.map((e) => <EventRow key={e.id} e={e} showDate />)
            ) : (
              <p className={text.caption}>No deadlines this month.</p>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function EventRow({ e, showDate }: { e: CalendarEvent; showDate?: boolean }) {
  const t = TYPE[e.type];
  const inner = (
    <>
      <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', t.dot)} />
      <span className="min-w-0 flex-1">
        <span className={cn(text.bodyStrong, 'block truncate')}>{e.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <CourseTag course={e.course} />
          <span className={text.meta}>
            {showDate &&
              `${formatDate(e.startsAt, { weekday: 'short', day: 'numeric', month: 'short' })} · `}
            {e.endsAt
              ? formatTimeRange(e.startsAt, e.endsAt)
              : `${t.label} · ${formatTime(e.startsAt)}`}
          </span>
        </span>
      </span>
      {e.status && <StatusBadge status={e.status} />}
    </>
  );
  return (
    <li>
      {e.link ? (
        <PathLink to={e.link} className={cn(surface.row, '-mx-2 flex items-start gap-3 p-2')}>
          {inner}
        </PathLink>
      ) : (
        <div className="-mx-2 flex items-start gap-3 p-2">{inner}</div>
      )}
    </li>
  );
}
