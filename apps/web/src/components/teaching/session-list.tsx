import type { TeacherSessionItem } from '@ailab/contracts';
import { CalendarCheck2, CalendarX2, Pencil } from 'lucide-react';
import { useState } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { layout, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { useDeleteSession } from '@/lib/teacher';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from './confirm-dialog';
import { SessionDialog } from './session-dialog';
import { SESSION_KIND, SessionAction, sessionTime } from './parts';

const DAY = 864e5;

/** A stable range around today, in whole days, so query keys don't change every render. */
export function useDayRange(back: number, ahead: number) {
  const [range] = useState(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return {
      from: new Date(start.getTime() - back * DAY).toISOString(),
      to: new Date(start.getTime() + ahead * DAY).toISOString(),
    };
  });
  return range;
}

/**
 * Sessions split the way a register is used: what still needs marking, what's coming,
 * and what was taken (each can be opened again to correct it).
 */
export function SessionBoard({
  sessions,
  showCourse,
  canCancel,
}: {
  sessions: TeacherSessionItem[];
  showCourse?: boolean;
  /** The course teacher may cancel sessions that haven't been marked. */
  canCancel?: boolean;
}) {
  const [cancelling, setCancelling] = useState<TeacherSessionItem | null>(null);
  const [editing, setEditing] = useState<TeacherSessionItem | null>(null);
  const del = useDeleteSession();
  const onCancel = canCancel ? setCancelling : undefined;
  const onEdit = canCancel ? setEditing : undefined;
  const now = Date.now();
  const started = (s: TeacherSessionItem) => new Date(s.startsAt).getTime() - 15 * 60e3 <= now;
  const due = sessions.filter((s) => !s.takenAt && started(s)).reverse();
  const upcoming = sessions.filter((s) => !s.takenAt && !started(s)).slice(0, 10);
  const taken = sessions
    .filter((s) => s.takenAt)
    .reverse()
    .slice(0, 15);
  return (
    <div className={layout.stack}>
      <Group
        title="Needs attendance"
        empty={
          <EmptyState
            compact
            icon={CalendarCheck2}
            title="All marked"
            description="Every session that has started has its attendance."
          />
        }
        items={due}
        showCourse={showCourse}
        onCancel={onCancel}
        onEdit={onEdit}
        highlight
      />
      <div className={cn('grid grid-cols-1 items-start xl:grid-cols-2', layout.gap)}>
        <Group
          title="Coming up"
          items={upcoming}
          showCourse={showCourse}
          onCancel={onCancel}
          onEdit={onEdit}
          empty={<p className={text.caption}>Nothing scheduled.</p>}
        />
        <Group
          title="Taken"
          items={taken}
          showCourse={showCourse}
          onEdit={onEdit}
          empty={<p className={text.caption}>No attendance taken yet.</p>}
        />
      </div>
      {editing && (
        <SessionDialog
          key={editing.id}
          courseId={editing.course.id}
          editing={editing}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title="Cancel this session?"
        description={
          cancelling
            ? `${cancelling.title || SESSION_KIND[cancelling.kind]} on ${formatDate(cancelling.startsAt, { weekday: 'long', day: 'numeric', month: 'long' })}, ${sessionTime(cancelling)}. It leaves the register and students' calendars.`
            : ''
        }
        confirm="Cancel session"
        done="Session cancelled"
        onConfirm={() => del.mutateAsync(cancelling!.id)}
      />
    </div>
  );
}

function Group({
  title,
  items,
  empty,
  showCourse,
  highlight,
  onCancel,
  onEdit,
}: {
  title: string;
  items: TeacherSessionItem[];
  empty: React.ReactNode;
  showCourse?: boolean;
  highlight?: boolean;
  onCancel?: (s: TeacherSessionItem) => void;
  onEdit?: (s: TeacherSessionItem) => void;
}) {
  return (
    <Card>
      <CardHeader
        className="items-center"
        action={
          <>
            {items.length > 0 && (
              <span className={cn(text.meta, highlight && 'font-semibold text-warning')}>
                {items.length}
              </span>
            )}
          </>
        }
      >
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length ? (
          <ul className="divide-y divide-line-soft">
            {items.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="flex min-w-0 items-center gap-4">
                  <span className="w-12 shrink-0 text-center">
                    <span className={cn(text.overline, 'block')}>
                      {formatDate(s.startsAt, { month: 'short' })}
                    </span>
                    <span className="block text-2xl font-semibold tabular">
                      {formatDate(s.startsAt, { day: 'numeric' })}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      {showCourse && <CourseTag course={s.course} />}
                      <span className={text.bodyStrong}>{s.title || SESSION_KIND[s.kind]}</span>
                    </span>
                    <span className={cn(text.meta, 'block')}>
                      {formatDate(s.startsAt, { weekday: 'short' })} · {sessionTime(s)}
                      {s.room && ` · ${s.room}`}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <SessionAction s={s} />
                  {onEdit && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Change the session on ${formatDate(s.startsAt, { day: 'numeric', month: 'short' })}`}
                      title="Change time or room"
                      onClick={() => onEdit(s)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                  )}
                  {onCancel && !s.takenAt && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Cancel the session on ${formatDate(s.startsAt, { day: 'numeric', month: 'short' })}`}
                      title="Cancel session"
                      onClick={() => onCancel(s)}
                    >
                      <CalendarX2 aria-hidden />
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          empty
        )}
      </CardContent>
    </Card>
  );
}
