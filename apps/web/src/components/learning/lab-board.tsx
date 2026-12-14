import type { LabItem } from '@ailab/contracts';
import { Link } from '@tanstack/react-router';
import { FlaskConical, Lock } from 'lucide-react';
import { startTransition, useState, ViewTransition } from 'react';
import { CourseTag } from '@/components/learning/course-tag';
import { DueChip } from '@/components/learning/due-chip';
import { LAB_LABEL } from '@/components/learning/labels';
import { labSteps } from '@/components/learning/lab-stages';
import { StatusBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Segmented } from '@/components/ui/segmented';
import { layout, surface, text } from '@/design/system';
import { cn } from '@/lib/utils';
import { Count } from '@/components/ui/count';

function label(l: LabItem) {
  if (l.locked) return 'Locked';
  if (l.status !== 'NOT_STARTED') return LAB_LABEL[l.status];
  if (l.codeStatus === 'PASSED') return 'Ready to submit';
  if (l.codeStatus !== 'NOT_STARTED') return 'In progress';
  return 'Not started';
}

type Filter = 'open' | 'attention' | 'done' | 'all';

/**
 * Experiments from first line of code to verified code: progress, counts by stage, a filter
 * and one row per experiment. Used by the Lab page (every course) and a course's Experiments
 * section (one course, so the course tag is left out).
 */
export function LabBoard({
  labs,
  showCourse = true,
  emptyText = 'No experiments here.',
}: {
  labs: LabItem[];
  showCourse?: boolean;
  /** Shown when there are no experiments at all. */
  emptyText?: string;
}) {
  const [filter, setFilter] = useState<Filter>('open');
  if (!labs.length) {
    return (
      <Card className="p-3">
        <EmptyState icon={FlaskConical} description={emptyText} />
      </Card>
    );
  }
  const verified = labs.filter((l) => l.status === 'VERIFIED').length;
  const attention = labs.filter((l) => l.status === 'CORRECTION_REQUESTED');
  const inReview = labs.filter((l) => ['SUBMITTED', 'IN_REVIEW'].includes(l.status)).length;
  const shown = labs.filter((l) =>
    filter === 'open'
      ? !l.locked && l.status !== 'VERIFIED'
      : filter === 'attention'
        ? l.status === 'CORRECTION_REQUESTED'
        : filter === 'done'
          ? l.status === 'VERIFIED'
          : true,
  );
  const pct = labs.length ? Math.round((verified / labs.length) * 100) : 0;
  return (
    <div className={cn('stagger grid grid-cols-1 lg:grid-cols-12', layout.gap)}>
      <Card className="flex items-center gap-6 p-6 lg:col-span-5">
        <ProgressRing
          value={pct}
          size={116}
          stroke={11}
          label={`${verified} of ${labs.length} experiments verified`}
        >
          <Count value={pct} suffix="%" className="text-3xl font-semibold tabular" />
        </ProgressRing>
        <div>
          <p className={text.heading}>Experiments verified</p>
          <p className={cn(text.kpi, 'mt-1')}>
            <Count value={verified} />
            <span className="text-3xl text-ink-muted">/{labs.length}</span>
          </p>
        </div>
      </Card>
      <div className={cn('grid grid-cols-3 lg:col-span-7', layout.gap)}>
        {[
          {
            n: labs.filter((l) => !l.locked && l.status === 'NOT_STARTED').length,
            l: 'Coding',
            tone: 'bg-data-blue-soft',
          },
          { n: inReview, l: 'In code review', tone: 'bg-data-sand-soft' },
          {
            n: attention.length,
            l: 'Need fixing',
            tone: attention.length ? 'bg-danger-soft' : 'bg-data-sage-soft',
          },
        ].map((s) => (
          <div key={s.l} className={cn('flex flex-col justify-between rounded-card p-5', s.tone)}>
            <Count value={s.n} className="text-6xl font-semibold tabular" />
            <span className={cn(text.bodyStrong, 'mt-4')}>{s.l}</span>
          </div>
        ))}
      </div>

      <div className="lg:col-span-12">
        <Segmented
          label="Show"
          value={filter}
          // A transition, so the rows that stay glide to their new places (theme.css, .reflow).
          onChange={(v) => startTransition(() => setFilter(v))}
          options={[
            { value: 'open', label: 'Open' },
            { value: 'attention', label: `Need fixing · ${attention.length}` },
            { value: 'done', label: 'Verified' },
            { value: 'all', label: 'All' },
          ]}
        />
      </div>

      <Card className="p-3 lg:col-span-12">
        {shown.length ? (
          <ul className="stagger-inner">
            {shown.map((l) => (
              <ViewTransition key={l.id} name={`lab-row-${l.id}`} default="none" update="reflow">
                <LabRow l={l} showCourse={showCourse} />
              </ViewTransition>
            ))}
          </ul>
        ) : (
          <EmptyState icon={FlaskConical} description="No experiments here." />
        )}
      </Card>
    </div>
  );
}

function LabRow({ l, showCourse }: { l: LabItem; showCourse: boolean }) {
  const steps = labSteps(l.codeStatus, l.status);
  const body = (
    <>
      <span
        className={cn(
          'grid size-12 shrink-0 place-items-center rounded-full text-lg font-semibold tabular',
          l.locked ? 'bg-shell text-ink-muted' : 'bg-data-sage-soft text-data-sage-deep',
        )}
      >
        {l.locked ? <Lock className="size-4" aria-hidden /> : l.number}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn(text.bodyStrong, 'block truncate')}>{l.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {showCourse && <CourseTag course={l.course} />}
          {!l.locked && (
            <DueChip
              dueAt={l.dueAt}
              done={['SUBMITTED', 'IN_REVIEW', 'VERIFIED'].includes(l.status)}
            />
          )}
        </span>
      </span>
      <span className="hidden items-center gap-1.5 md:flex" aria-hidden>
        {steps.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span
              className={cn(
                'h-2 w-8 rounded-full',
                s.state === 'done'
                  ? 'bg-accent'
                  : s.state === 'current'
                    ? 'bg-primary'
                    : s.state === 'attention'
                      ? 'bg-danger'
                      : 'bg-shell',
              )}
            />
          </span>
        ))}
      </span>
      <span className="w-16 text-right text-lg font-semibold tabular">
        {l.marks != null ? (
          <>
            {l.marks}
            <span className="text-sm text-ink-muted">/{l.maxMarks}</span>
          </>
        ) : (
          <span className="text-sm text-ink-faint">—/{l.maxMarks}</span>
        )}
      </span>
      <StatusBadge status={label(l)} className="hidden w-36 justify-center sm:inline-flex" />
    </>
  );
  return (
    <li>
      {l.locked ? (
        <div className="flex items-center gap-4 p-3 opacity-60">{body}</div>
      ) : (
        <Link
          to="/courses/$courseId/experiments/$experimentId"
          params={{ courseId: l.course.id, experimentId: l.id }}
          className={cn(surface.row, 'flex items-center gap-4 p-3')}
        >
          {body}
        </Link>
      )}
    </li>
  );
}
