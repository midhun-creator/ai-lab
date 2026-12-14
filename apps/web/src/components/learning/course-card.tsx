import type { CourseSummary } from '@ailab/contracts';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, CalendarClock, Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { CourseBand, nameClickedBand } from './course-band';
import { surface, text, tintSolid, tintText } from '@/design/system';
import { formatDate, formatTime } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** A course at a glance: colour band, code, title, teacher, progress and the next class. */
export function CourseCard({ course, tilt }: { course: CourseSummary; tilt?: 'left' | 'right' }) {
  return (
    <Card
      tilt={tilt}
      interactive
      data-course-card=""
      className="group relative flex flex-col overflow-hidden"
    >
      <Link
        to="/courses/$courseId"
        params={{ courseId: course.id }}
        viewTransition
        onClick={nameClickedBand(course.id)}
        className="absolute inset-0 z-10 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        aria-label={`Open ${course.title}`}
      />
      <div className={cn(surface.media, 'relative h-24', tintText[course.tint])}>
        {/* Soft circles: each course gets the same pattern in its own colour. Opening the
            course morphs this band into the page's banner. */}
        <CourseBand courseId={course.id} tint={course.tint} variant="card" />
        <div className="relative flex h-full items-start justify-between p-5">
          <span className="text-sm font-semibold tracking-wide">{course.code}</span>
          <span className="grid size-9 place-items-center rounded-full bg-surface/80 text-ink transition-transform duration-[var(--dur-element)] group-hover:rotate-45">
            <ArrowUpRight className="size-4" aria-hidden />
          </span>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className={cn(text.heading, 'leading-tight')}>{course.title}</h3>
        <p className={cn(text.meta, 'mt-1 flex items-center gap-1.5')}>
          <Users className="size-3.5" aria-hidden />
          {course.teachers.map((t) => t.fullName).join(', ') || 'No teacher yet'}
        </p>
        <div className="mt-5">
          <div className="mb-2 flex items-baseline justify-between">
            <span className={text.meta}>Progress</span>
            <span className="text-sm font-semibold tabular">{course.progress}%</span>
          </div>
          <ProgressBar
            value={course.progress}
            fill={tintSolid[course.tint]}
            label={`${course.title} progress`}
          />
        </div>
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line-soft pt-4">
          <span className={cn(text.meta, 'flex items-center gap-1.5 truncate')}>
            <CalendarClock className="size-3.5 shrink-0" aria-hidden />
            {course.nextSession
              ? `${formatDate(course.nextSession.startsAt, { weekday: 'short' })} ${formatTime(course.nextSession.startsAt)} · ${course.nextSession.kind === 'LAB' ? 'Lab' : course.nextSession.kind === 'TUTORIAL' ? 'Tutorial' : 'Lecture'}`
              : 'No upcoming class'}
          </span>
          {course.dueCount > 0 && (
            <span className="shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
              {course.dueCount} to do
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
