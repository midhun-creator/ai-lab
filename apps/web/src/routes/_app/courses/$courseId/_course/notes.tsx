import type { ResourceKind } from '@ailab/contracts';
import { createFileRoute } from '@tanstack/react-router';
import { NotebookText } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { activityLook } from '@/components/learning/activity-meta';
import { ActivityLink, LockedRow } from '@/components/learning/activity-row';
import { activitiesOf, useCourse } from '@/components/learning/course-sections';
import { StatusBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Segmented } from '@/components/ui/segmented';
import { layout, text } from '@/design/system';
import { cn } from '@/lib/utils';

/**
 * Everything to read and watch in the course (pages, links, videos, files), grouped by the
 * module it belongs to. These are the module path's own resources, not copies: opening one
 * here or from Overview is the same item, and finishing it counts once.
 */
export const Route = createFileRoute('/_app/courses/$courseId/_course/notes')({
  component: NotesSection,
});

type Filter = 'all' | ResourceKind;

function NotesSection() {
  const c = useCourse();
  const notes = activitiesOf(c, 'RESOURCE');
  const [filter, setFilter] = useState<Filter>('all');

  if (!notes.length) {
    return (
      <Card className="p-3">
        <EmptyState icon={NotebookText} description="Your teacher hasn't shared any notes yet." />
      </Card>
    );
  }

  const open = notes.filter((n) => n.module.state === 'OPEN');
  const done = open.filter((n) => n.completed).length;
  const kinds = [...new Set(notes.map((n) => n.meta.resourceKind ?? 'PAGE'))];
  const shown = notes.filter((n) => filter === 'all' || (n.meta.resourceKind ?? 'PAGE') === filter);
  const modules = c.modules
    .map((m) => ({ m, items: shown.filter((n) => n.module.id === m.id) }))
    .filter((g) => g.items.length);

  return (
    <div className={cn('stagger', layout.stack)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {kinds.length > 1 ? (
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              ...kinds.map((k) => ({ value: k, label: plural(activityLook('RESOURCE', k).label) })),
            ]}
          />
        ) : (
          <span />
        )}
        <div className="flex w-full items-center gap-3 sm:w-64">
          <ProgressBar
            value={open.length ? Math.round((done / open.length) * 100) : 0}
            label={`${done} of ${open.length} done`}
            className="flex-1"
          />
          <span className={cn(text.meta, 'shrink-0 tabular')}>
            {done}/{open.length} done
          </span>
        </div>
      </div>

      {modules.map(({ m, items }) => (
        <Card key={m.id} className={cn('p-3', m.state !== 'OPEN' && 'bg-surface/70')}>
          <div className="flex items-center gap-3 px-3 pb-2 pt-3">
            <p className={cn(text.overline, 'flex-1 truncate')}>
              Module {m.position} · {m.title}
            </p>
            {m.state !== 'OPEN' && (
              <StatusBadge status={m.state === 'LOCKED' ? 'Locked' : 'Scheduled'} />
            )}
          </div>
          <ul className="stagger-inner">
            {items.map((a, i) => (
              <li key={a.id} style={{ '--i': i } as CSSProperties}>
                {m.state === 'OPEN' ? <ActivityLink courseId={c.id} a={a} /> : <LockedRow a={a} />}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

/** "Reading" → "Readings", "Link" → "Links". */
function plural(label: string) {
  return `${label}s`;
}
