import {
  ASSESSMENT_SCHEMES,
  type AssessmentScheme,
  type ComputedMarks,
  computeMarks,
  formatMark,
  type MarkComponent,
  type StudentCourseMarks,
} from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Count } from '@/components/ui/count';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ProgressRing } from '@/components/ui/progress-ring';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { studentQueries } from '@/lib/student';
import { cn } from '@/lib/utils';
import { schemeFormula } from './marks-table';

/** A student's own internal marks for one course: the total, then each part of it. */
export function StudentMarks({ courseId }: { courseId: string }) {
  const q = useQuery(studentQueries.marks(courseId));
  return (
    <QueryView
      query={q}
      skeleton={
        <div className={cn('grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
          <Skeleton className="h-72 rounded-card lg:col-span-4" />
          <Skeleton className="h-96 rounded-card lg:col-span-8" />
        </div>
      }
    >
      {(d) => <Breakdown data={d} />}
    </QueryView>
  );
}

function Breakdown({ data }: { data: StudentCourseMarks }) {
  const scheme = ASSESSMENT_SCHEMES[data.kind];
  const m = computeMarks(scheme, data.row.entries, data.row.attendance);
  const pending = scheme.components.filter((c) => c.counts && m.values[c.key] == null);
  const groups = [...new Set(scheme.components.map((c) => c.group))];

  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <Card className="flex flex-col items-center p-7 text-center lg:col-span-4">
        <p className={text.overline}>{scheme.label} · internal marks</p>
        <ProgressRing
          value={m.total == null ? 0 : (m.total / scheme.total) * 100}
          size={152}
          stroke={12}
          label={m.total == null ? 'No marks yet' : `${m.total} out of ${scheme.total}`}
          className="mt-6"
        >
          <span className="flex items-baseline">
            {m.total == null ? (
              <span className="text-4xl font-semibold text-ink-faint">—</span>
            ) : (
              <Count value={m.total} className="text-5xl font-semibold tracking-[-0.02em]" />
            )}
            <span className="ml-1 text-lg text-ink-muted tabular">/{scheme.total}</span>
          </span>
        </ProgressRing>
        <p className={cn(text.bodyStrong, 'mt-6')}>
          {m.total == null ? 'No marks yet' : m.complete ? 'All marks are in' : 'Total so far'}
        </p>
        <p className={cn(text.caption, 'mt-1')}>
          {m.total == null
            ? 'Your teacher adds marks here after each test.'
            : pending.length
              ? `Still to come: ${pending.map((c) => c.label).join(', ')}.`
              : 'Rounded up to a whole mark.'}
        </p>
        {data.updatedAt && (
          <p className={cn(text.meta, 'mt-auto pt-6')}>Updated {formatDateTime(data.updatedAt)}</p>
        )}
      </Card>

      <Card className="p-7 lg:col-span-8">
        <h2 className={text.heading}>Breakdown</h2>
        <div className="mt-5 grid gap-6">
          {groups.map((g) => (
            <section key={g} aria-label={g}>
              <p className={text.overline}>{g}</p>
              <ul className="mt-2">
                {scheme.components
                  .filter((c) => c.group === g)
                  .map((c) => (
                    <ComponentRow key={c.key} c={c} m={m} scheme={scheme} />
                  ))}
              </ul>
            </section>
          ))}
        </div>
        <p className={cn(text.meta, 'mt-6 border-t border-line-soft pt-5 leading-6')}>
          {schemeFormula(scheme)}. The total is rounded up to a whole mark.
        </p>
      </Card>
    </div>
  );
}

function ComponentRow({
  c,
  m,
  scheme,
}: {
  c: MarkComponent;
  m: ComputedMarks;
  scheme: AssessmentScheme;
}) {
  const v = m.values[c.key] ?? null;
  const note =
    c.source === 'average'
      ? `Average of ${c.of.map((k) => scheme.components.find((x) => x.key === k)?.label).join(' and ')}`
      : c.source === 'attendance'
        ? m.attendanceSource === 'teacher'
          ? 'Set by your teacher'
          : m.attendancePct != null
            ? `${m.attendancePct}% of classes attended`
            : 'No classes recorded yet'
        : c.counts
          ? null
          : 'Counts through the average';
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 border-b border-line-soft py-3.5 last:border-0">
      <div className="min-w-0">
        <p className={cn(c.counts ? text.bodyStrong : text.body)}>{c.label}</p>
        {note && <p className={text.meta}>{note}</p>}
      </div>
      <p className="text-right tabular">
        <span
          className={cn(
            'text-lg font-semibold',
            v == null && 'text-ink-faint',
            !c.counts && 'font-medium text-ink-muted',
          )}
        >
          {formatMark(v)}
        </span>
        <span className="text-md text-ink-muted"> / {formatMark(c.max)}</span>
      </p>
      <ProgressBar
        value={v == null ? 0 : (v / c.max) * 100}
        fill={c.counts ? 'bg-accent' : 'bg-line-strong'}
        className="col-span-2 h-1.5"
        label={`${c.label} ${formatMark(v)} out of ${formatMark(c.max)}`}
      />
    </li>
  );
}
