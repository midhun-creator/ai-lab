import { integrityBand, type IntegrityTaskItem } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ChevronRight,
  FileText,
  FlaskConical,
  Layers,
  ScanSearch,
  ShieldQuestion,
} from 'lucide-react';
import { useState } from 'react';
import { BAND_LABEL, runHeadline } from '@/components/integrity/parts';
import { CourseTag } from '@/components/learning/course-tag';
import { PageHeader } from '@/components/shell/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { IconTile } from '@/components/ui/icon-tile';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { StatCard } from '@/components/ui/stat-card';
import { layout, similarity, surface, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { integrityQueries, sourcePath } from '@/lib/integrity';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/integrity/')({
  component: IntegrityPage,
});

type Filter = 'all' | 'LAB' | 'ASSIGNMENT' | 'flagged';

function IntegrityPage() {
  const q = useQuery(integrityQueries.overview());
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <>
      <PageHeader
        title="Integrity"
        subtitle="Check whether students handed in the same code, copied or renamed"
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            <div className={cn('grid grid-cols-1 md:grid-cols-3', layout.gap)}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-40 rounded-card" />
              ))}
            </div>
            <Skeleton className="h-96 rounded-card" />
          </div>
        }
      >
        {(tasks) => {
          const checked = tasks.filter((t) => t.latest?.status === 'DONE');
          const pending = checked.reduce((n, t) => n + (t.latest?.pending ?? 0), 0);
          const groups = checked.reduce((n, t) => n + (t.latest?.clusterCount ?? 0), 0);
          const flagged = (t: IntegrityTaskItem) =>
            !!t.latest &&
            t.latest.flagged.veryHigh + t.latest.flagged.high + t.latest.flagged.medium > 0;
          const shown = tasks.filter((t) =>
            filter === 'all' ? true : filter === 'flagged' ? flagged(t) : t.source === filter,
          );
          return (
            <div className={cn('stagger', layout.stack)}>
              <div className={cn('grid grid-cols-1 md:grid-cols-3', layout.gap)}>
                <StatCard
                  icon={ScanSearch}
                  tone="blue"
                  label="Checked"
                  value={checked.length}
                  caption={`of ${tasks.length} tasks`}
                />
                <StatCard
                  icon={ShieldQuestion}
                  tone="clay"
                  label="Awaiting your call"
                  value={pending}
                  caption={pending === 1 ? 'pair' : 'pairs'}
                />
                <StatCard
                  icon={Layers}
                  tone="lavender"
                  label="Groups sharing code"
                  value={groups}
                  caption="three or more students"
                />
              </div>
              <Segmented
                label="Show"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: `All · ${tasks.length}` },
                  { value: 'flagged', label: `Flagged · ${tasks.filter(flagged).length}` },
                  { value: 'LAB', label: 'Lab' },
                  { value: 'ASSIGNMENT', label: 'Assignments' },
                ]}
              />
              {shown.length ? (
                <Card className="p-3">
                  <ul className="stagger-inner">
                    {shown.map((t) => (
                      <TaskRow key={t.id} t={t} />
                    ))}
                  </ul>
                </Card>
              ) : (
                <EmptyState
                  icon={ScanSearch}
                  title={tasks.length ? 'Nothing here' : 'No tasks yet'}
                  description={
                    tasks.length
                      ? 'No task matches this filter.'
                      : 'Experiments and assignments from your courses appear here once you set them.'
                  }
                />
              )}
            </div>
          );
        }}
      </QueryView>
    </>
  );
}

function TaskRow({ t }: { t: IntegrityTaskItem }) {
  const r = t.latest;
  const band = r?.highest != null ? integrityBand(r.highest) : null;
  return (
    <li>
      <Link
        to="/integrity/$source/$taskId"
        params={{ source: sourcePath(t.source), taskId: t.id }}
        className={cn(
          surface.row,
          'flex flex-wrap items-center gap-x-4 gap-y-3 p-3 sm:flex-nowrap',
        )}
      >
        <IconTile
          icon={t.source === 'LAB' ? FlaskConical : FileText}
          tone={t.source === 'LAB' ? 'sage' : 'sand'}
          size="sm"
        />
        <span className="min-w-0 flex-1 basis-60">
          <span className={cn(text.bodyStrong, 'block truncate')}>
            {t.number != null ? `Experiment ${t.number}: ` : ''}
            {t.title}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <CourseTag course={t.course} />
            <span className={text.meta}>
              {t.submissions} {t.submissions === 1 ? 'submission' : 'submissions'} · due{' '}
              {formatDate(t.dueAt, { day: 'numeric', month: 'short' })}
              {t.language && ` · ${t.language}`}
            </span>
          </span>
        </span>
        <span className="min-w-0 flex-1 basis-48">
          {r ? (
            <>
              <span className="block truncate text-md">{runHeadline(r)}</span>
              <span className={cn(text.meta, 'block truncate')}>
                {r.status === 'DONE' && r.pending > 0 ? `${r.pending} to review · ` : ''}
                {formatDate(r.startedAt, { day: 'numeric', month: 'short' })}
              </span>
            </>
          ) : (
            <span className={text.meta}>
              {t.submissions < 2 ? 'Needs two submissions' : 'Not checked yet'}
            </span>
          )}
        </span>
        <span className="flex w-36 items-center justify-end gap-3">
          {band && r?.status === 'DONE' ? (
            <span className="flex items-center gap-2">
              <span className={cn('size-2.5 rounded-full', similarity.bandFill[band])} />
              <span className={cn('font-semibold tabular', similarity.bandInk[band])}>
                {r.highest}%
              </span>
              <span className={text.meta}>{BAND_LABEL[band].toLowerCase()}</span>
            </span>
          ) : (
            <StatusBadge
              status={
                !r
                  ? 'Not checked'
                  : r.status === 'RUNNING'
                    ? 'Running'
                    : r.status === 'FAILED'
                      ? 'Failed'
                      : 'Checked'
              }
            />
          )}
          <ChevronRight className="size-4 text-ink-faint" aria-hidden />
        </span>
      </Link>
    </li>
  );
}
