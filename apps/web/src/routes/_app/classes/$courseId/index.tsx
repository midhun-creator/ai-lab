import { ASSESSMENT_SCHEMES, type ClassOverview } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { CalendarOff, Check, FilePlus2, FlaskConical, Megaphone, Rows3, Send } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { actionError } from '@/components/review/review-parts';
import type { ReactNode } from 'react';
import { SESSION_KIND, SessionAction, sessionTime } from '@/components/teaching/parts';
import { SessionDialog } from '@/components/teaching/session-dialog';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { layout, surface, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { teacherQueries, useUpdateClass } from '@/lib/teacher';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/classes/$courseId/')({
  component: ClassOverviewPage,
});

function ClassOverviewPage() {
  const { courseId } = Route.useParams();
  const q = useQuery(teacherQueries.class(courseId));
  if (!q.data) return null; // the layout shows the loading and error states
  return <Body c={q.data} />;
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className={cn(surface.well, 'p-4')}>
      <p className={text.label}>{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-[-0.01em] tabular">{value}</p>
      {sub && <p className={cn(text.meta, 'mt-1')}>{sub}</p>}
    </div>
  );
}

function Body({ c }: { c: ClassOverview }) {
  const scheme = ASSESSMENT_SCHEMES[c.course.kind];
  const teacher = c.role === 'TEACHER';
  const pctOrDash = (n: number | null) => (n == null ? '—' : `${n}%`);
  return (
    <div className={cn('stagger', layout.stack)}>
      {teacher && c.course.status === 'DRAFT' && <SetUp c={c} />}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <p className={text.overline}>
              {scheme.label} course · internal marks out of {scheme.total}
              {c.course.credits != null && ` · ${c.course.credits} credits`}
            </p>
            {c.course.description && <p className="mt-2 text-lg">{c.course.description}</p>}
          </div>
          {teacher && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to="/classes/$courseId/content" params={{ courseId: c.course.id }}>
                  <Rows3 aria-hidden /> Content
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="/classes/$courseId/lab/new" params={{ courseId: c.course.id }}>
                  <FlaskConical aria-hidden /> New experiment
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="/assignments/new" search={{ course: c.course.id }}>
                  <FilePlus2 aria-hidden /> New assignment
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/classes/$courseId/announcements" params={{ courseId: c.course.id }}>
                  <Megaphone aria-hidden /> Announce
                </Link>
              </Button>
            </div>
          )}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          <Stat label="Students" value={c.students} />
          <Stat
            label="Attendance"
            value={
              <span
                className={cn(
                  c.stats.attendancePct != null &&
                    c.stats.attendancePct < c.threshold &&
                    'text-danger',
                )}
              >
                {pctOrDash(c.stats.attendancePct)}
              </span>
            }
            sub={`${c.stats.sessionsTaken} sessions taken`}
          />
          <Stat
            label="Work handed in"
            value={pctOrDash(c.stats.assignmentPct)}
            sub="of assignments due"
          />
          <Stat
            label="Lab verified"
            value={pctOrDash(c.stats.labVerifiedPct)}
            sub="of experiments"
          />
          <Stat
            label="To review"
            value={c.stats.toReview}
            sub={
              <Link to="/review" className="hover:text-ink">
                Open review
              </Link>
            }
          />
          <Stat
            label="At risk"
            value={
              <span className={cn(c.stats.atRisk > 0 && 'text-danger')}>{c.stats.atRisk}</span>
            }
            sub={
              <Link
                to="/classes/$courseId/students"
                params={{ courseId: c.course.id }}
                className="hover:text-ink"
              >
                See students
              </Link>
            }
          />
        </div>
      </Card>

      <div className={cn('grid grid-cols-1 items-start xl:grid-cols-5', layout.gap)}>
        <Card className="xl:col-span-3">
          <CardHeader
            className="items-center"
            action={<>{teacher && <SessionDialog courseId={c.course.id} />}</>}
          >
            <CardTitle>Coming up</CardTitle>
          </CardHeader>
          <CardContent>
            {c.upcoming.length ? (
              <ul className="divide-y divide-line-soft">
                {c.upcoming.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <span className="flex min-w-0 items-center gap-4">
                      <span className="w-14 shrink-0 text-center">
                        <span className={cn(text.overline, 'block')}>
                          {formatDate(s.startsAt, { weekday: 'short' })}
                        </span>
                        <span className="block text-2xl font-semibold tabular">
                          {formatDate(s.startsAt, { day: 'numeric' })}
                        </span>
                      </span>
                      <span className="min-w-0">
                        <span className={cn(text.bodyStrong, 'block')}>
                          {s.title || SESSION_KIND[s.kind]}
                        </span>
                        <span className={text.meta}>
                          {sessionTime(s)} · {SESSION_KIND[s.kind]}
                          {s.room && ` · ${s.room}`}
                        </span>
                      </span>
                    </span>
                    <SessionAction s={s} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={CalendarOff}
                title="Nothing scheduled"
                description="Add a session to take attendance for it."
              />
            )}
          </CardContent>
        </Card>

        <div className={cn('xl:col-span-2', layout.stack)}>
          <Card>
            <CardHeader>
              <CardTitle>Teaching team</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {c.staff.map((p) => (
                  <li key={p.id} className="flex items-center gap-3">
                    <UserAvatar name={p.fullName} className="size-9" />
                    <span className={cn(text.bodyStrong, 'flex-1')}>{p.fullName}</span>
                    <Badge tone={p.role === 'TEACHER' ? 'accent' : 'neutral'}>
                      {p.role === 'TEACHER' ? 'Teacher' : 'Assistant'}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader
              className="items-center"
              action={
                <>
                  <Link
                    to="/classes/$courseId/announcements"
                    params={{ courseId: c.course.id }}
                    className={cn(text.meta, 'hover:text-ink')}
                  >
                    All
                  </Link>
                </>
              }
            >
              <CardTitle>Announcements</CardTitle>
            </CardHeader>
            <CardContent>
              {c.announcements.length ? (
                <ul className="space-y-4">
                  {c.announcements.slice(0, 3).map((a) => (
                    <li key={a.id}>
                      <p className={text.bodyStrong}>{a.title}</p>
                      <p className="mt-1 line-clamp-2 text-md text-ink-muted">{a.body}</p>
                      <p className={cn(text.meta, 'mt-1')}>
                        {a.author.fullName} · {formatRelative(a.publishedAt)}
                        {a.editedAt && ' · edited'}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={text.caption}>Nothing posted to this course yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** A draft class: what to set up before students see it, and the button that opens it to them. */
function SetUp({ c }: { c: ClassOverview }) {
  const content = useQuery(teacherQueries.content(c.course.id));
  const publish = useUpdateClass(c.course.id);
  const id = c.course.id;
  const published = content.data?.modules.filter((m) => m.status === 'PUBLISHED').length ?? 0;
  const steps: { done: boolean; label: string; to: ReactNode }[] = [
    {
      done: published > 0,
      label: 'Add a module with readings, assignments or experiments, and publish it',
      to: (
        <Link to="/classes/$courseId/content" params={{ courseId: id }}>
          Content
        </Link>
      ),
    },
    {
      done: c.students > 0,
      label: 'Add the students who take it',
      to: (
        <Link to="/classes/$courseId/students" params={{ courseId: id }}>
          Students
        </Link>
      ),
    },
    {
      done: c.upcoming.length > 0,
      label: 'Schedule its sessions, so attendance can be taken',
      to: (
        <Link to="/classes/$courseId/register" params={{ courseId: id }}>
          Register
        </Link>
      ),
    },
  ];
  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className={text.overline}>Draft · students can't see this course yet</p>
          <h2 className={cn(text.heading, 'mt-1')}>Get it ready, then publish</h2>
        </div>
        <Button
          disabled={publish.isPending}
          onClick={() =>
            publish.mutate(
              { status: 'PUBLISHED' },
              {
                onSuccess: () => toast.success('Course published to students'),
                onError: (e) => toast.error(actionError(e)),
              },
            )
          }
        >
          <Send aria-hidden /> Publish to students
        </Button>
      </div>
      <ol className="mt-5 grid gap-2">
        {steps.map((s, i) => (
          <li key={i} className={cn(surface.well, 'flex items-center gap-3 px-4 py-3')}>
            <span
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                s.done ? 'bg-success text-primary-foreground' : 'bg-surface text-ink-muted',
              )}
            >
              {s.done ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span className={cn('flex-1', text.body, s.done && 'text-ink-muted')}>{s.label}</span>
            <span
              className={cn(
                text.meta,
                'font-medium hover:text-ink [&_a]:underline-offset-2 hover:[&_a]:underline',
              )}
            >
              {s.to}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
