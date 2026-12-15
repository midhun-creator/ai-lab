import type { AttendanceStatus, SessionDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, CheckCheck, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { CourseTag } from '@/components/learning/course-tag';
import { actionError } from '@/components/review/review-parts';
import { PageHeader } from '@/components/shell/page-header';
import { ExportAttendanceDialog } from '@/components/teaching/export-attendance-dialog';
import { SESSION_KIND, sessionTime } from '@/components/teaching/parts';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { BackLink, QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDate, formatDateTime } from '@/lib/dates';
import { teacherQueries, useSaveAttendance } from '@/lib/teacher';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/register/$sessionId')({
  component: RollSheetPage,
});

const OPTIONS: { value: AttendanceStatus; short: string; label: string; on: string }[] = [
  { value: 'PRESENT', short: 'P', label: 'Present', on: 'bg-success text-primary-foreground' },
  { value: 'ABSENT', short: 'A', label: 'Absent', on: 'bg-danger text-primary-foreground' },
  { value: 'LATE', short: 'L', label: 'Late', on: 'bg-warning text-primary-foreground' },
  { value: 'EXCUSED', short: 'E', label: 'Excused', on: 'bg-info text-primary-foreground' },
];

function RollSheetPage() {
  const { sessionId } = Route.useParams();
  const q = useQuery(teacherQueries.session(sessionId));
  const s = q.data?.session;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/register">
            <BackLink>
              <ArrowLeft className="size-4" aria-hidden /> Register
            </BackLink>
          </Link>
        }
        title={s ? `${s.course.code} · ${s.title || SESSION_KIND[s.kind]}` : 'Attendance'}
        subtitle={
          s
            ? `${formatDate(s.startsAt, { weekday: 'long', day: 'numeric', month: 'long' })} · ${sessionTime(s)}${s.room ? ` · ${s.room}` : ''}`
            : undefined
        }
      />
      <QueryView query={q} skeleton={<Skeleton className="h-[560px] rounded-card" />}>
        {(d) => <Sheet key={`${d.session.id}:${d.session.takenAt}`} d={d} />}
      </QueryView>
    </>
  );
}

/** Everyone starts present; tap A, L or E for the exceptions, then save once. */
function Sheet({ d }: { d: SessionDetail }) {
  const initial = useMemo(
    () =>
      Object.fromEntries(d.roster.map((r) => [r.student.id, r.status ?? 'PRESENT'])) as Record<
        string,
        AttendanceStatus
      >,
    [d],
  );
  const [marks, setMarks] = useState(initial);
  const [query, setQuery] = useState('');
  const save = useSaveAttendance(d.session.id);
  const taken = !!d.session.takenAt;
  const changed = d.roster.filter((r) => marks[r.student.id] !== initial[r.student.id]).length;
  const counts = OPTIONS.map((o) => ({
    ...o,
    n: Object.values(marks).filter((m) => m === o.value).length,
  }));
  const t = query.trim().toLowerCase();
  const shown = d.roster.filter(
    (r) =>
      !t ||
      r.student.fullName.toLowerCase().includes(t) ||
      (r.student.registrationNo ?? '').toLowerCase().includes(t),
  );
  const dirty = !taken || changed > 0;

  const submit = () =>
    save.mutate(
      { marks: d.roster.map((r) => ({ studentId: r.student.id, status: marks[r.student.id]! })) },
      {
        onSuccess: (res) =>
          toast.success(
            taken
              ? `${res.changed} ${res.changed === 1 ? 'mark' : 'marks'} corrected`
              : 'Attendance saved',
            {
              description: res.warned
                ? `${res.warned} ${res.warned === 1 ? 'student was' : 'students were'} told they are below ${d.threshold}%.`
                : undefined,
            },
          ),
        onError: (e) => toast.error(actionError(e)),
      },
    );

  return (
    <div className={cn('pb-24', layout.stack)}>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <CourseTag course={d.session.course} />
          {counts.map((c) => (
            <span
              key={c.value}
              className="inline-flex items-center gap-2 rounded-full bg-shell px-3 py-1.5 text-md"
            >
              <span
                className={cn(
                  'grid size-5 place-items-center rounded-full text-xs font-semibold',
                  c.on,
                )}
              >
                {c.short}
              </span>
              <span className="font-semibold tabular">{c.n}</span>
              <span className="text-ink-muted">{c.label}</span>
            </span>
          ))}
          {taken && <Badge tone="success">Taken {formatDateTime(d.session.takenAt!)}</Badge>}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label className="relative min-w-0 flex-1 sm:w-64">
            <span className="sr-only">Find a student</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name or number"
              className="pl-10"
            />
          </label>
          <Button
            variant="outline"
            onClick={() =>
              setMarks(Object.fromEntries(d.roster.map((r) => [r.student.id, 'PRESENT'])))
            }
          >
            <CheckCheck aria-hidden /> All present
          </Button>
          <ExportAttendanceDialog
            courseId={d.session.course.id}
            sessionId={d.session.id}
            sessionSaved={taken}
            unsavedChanges={changed > 0}
          />
        </div>
      </Card>

      <Card className="p-2">
        <ul className="divide-y divide-line-soft">
          {shown.map((r) => {
            const value = marks[r.student.id]!;
            const low = r.pct != null && r.pct < d.threshold;
            return (
              <li
                key={r.student.id}
                className={cn(
                  'flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5',
                  value !== 'PRESENT' && 'bg-shell/60',
                )}
              >
                <span className="w-20 shrink-0 font-mono text-sm text-ink-muted">
                  {r.student.registrationNo ?? '—'}
                </span>
                <span className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                  <UserAvatar name={r.student.fullName} className="size-9" />
                  <span className="min-w-0">
                    <span className={cn(text.bodyStrong, 'block truncate')}>
                      {r.student.fullName}
                    </span>
                    <span className={cn(text.meta, low && 'font-medium text-danger')}>
                      {r.pct == null ? 'No attendance yet' : `${r.pct}% so far`}
                    </span>
                  </span>
                </span>
                <span
                  role="radiogroup"
                  aria-label={`${r.student.fullName}: attendance`}
                  className="inline-flex gap-1 rounded-full bg-shell p-1"
                >
                  {OPTIONS.map((o) => {
                    const on = value === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={o.label}
                        title={o.label}
                        onClick={() => setMarks((m) => ({ ...m, [r.student.id]: o.value }))}
                        className={cn(
                          'grid size-9 place-items-center rounded-full text-md font-semibold transition-colors duration-[var(--dur-micro)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-accent-soft',
                          on ? o.on : 'text-ink-muted hover:bg-surface hover:text-ink',
                        )}
                      >
                        {o.short}
                      </button>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
        {!shown.length && <p className={cn(text.caption, 'p-4')}>No one matches “{query}”.</p>}
      </Card>

      <div className="sticky bottom-4 z-10">
        <div
          className={cn(
            surface.bar,
            'flex flex-wrap items-center justify-between gap-3 py-2 pl-6 pr-2',
          )}
        >
          <p className={text.caption}>
            {taken
              ? changed
                ? `${changed} ${changed === 1 ? 'change' : 'changes'} to save`
                : 'Saved. Change a mark to correct it.'
              : `${counts[0]!.n} of ${d.roster.length} present`}
          </p>
          <Button onClick={submit} disabled={!dirty || save.isPending}>
            {save.isPending ? 'Saving…' : taken ? 'Save corrections' : 'Save attendance'}
          </Button>
        </div>
      </div>
    </div>
  );
}
