import type { AuditItem, AuditQuery } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ChevronDown, Download, ScrollText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { describeAction } from '@/components/admin/audit-text';
import { ConsoleHeader, Mono, Panel, SearchBox, Select } from '@/components/admin/console';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { surface, text } from '@/design/system';
import { formatDateTime } from '@/lib/dates';
import { adminApi, adminQueries, downloadExport } from '@/lib/admin';
import { cn } from '@/lib/utils';

type Category = NonNullable<AuditQuery['category']>;
type Search = { q?: string; category?: Category; from?: string; to?: string; actorId?: string };

const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'auth', label: 'Sign-in and passwords' },
  { value: 'user', label: 'Accounts' },
  { value: 'role', label: 'Roles' },
  { value: 'structure', label: 'Departments and structure' },
  { value: 'course', label: 'Courses and enrolment' },
  { value: 'grading', label: 'Grading and marks' },
  { value: 'settings', label: 'Settings and system' },
  { value: 'integrity', label: 'Similarity checks' },
  { value: 'other', label: 'Everything else' },
];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const Route = createFileRoute('/_app/admin/audit')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: typeof s.q === 'string' ? s.q : undefined,
    category: CATEGORIES.some((c) => c.value === s.category) ? (s.category as Category) : undefined,
    from: typeof s.from === 'string' && DATE.test(s.from) ? s.from : undefined,
    to: typeof s.to === 'string' && DATE.test(s.to) ? s.to : undefined,
    actorId: typeof s.actorId === 'string' ? s.actorId : undefined,
  }),
  component: AuditPage,
});

function AuditPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const set = (p: Partial<Search>) =>
    void navigate({ search: (s) => ({ ...s, ...p }), replace: true });
  const [q, setQ] = useState(search.q ?? '');
  useEffect(() => {
    const t = setTimeout(() => (search.q ?? '') !== q && set({ q: q || undefined }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  // Pages are fetched one after another with `before`; filters reset the list.
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const filterKey = JSON.stringify(search);
  useEffect(() => setCursors([undefined]), [filterKey]);

  return (
    <>
      <ConsoleHeader
        title="Audit log"
        trail={[{ label: 'Audit log' }]}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void downloadExport(adminApi.auditPath({ ...search, limit: 200 }))}
          >
            <Download aria-hidden />
            Export
          </Button>
        }
      />
      <Panel
        flush
        description="Every change to accounts, courses, grades and settings, who made it and from where. Nothing here can be edited or deleted."
        actions={
          <>
            <SearchBox
              value={q}
              onChange={setQ}
              placeholder="Action, person or record"
              className="w-60"
            />
            <Select
              label="Kind"
              value={search.category ?? ''}
              onChange={(e) =>
                set({ category: (e.target.value || undefined) as Category | undefined })
              }
            >
              <option value="">Everything</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
            <Input
              type="date"
              aria-label="From"
              className="h-9 w-40"
              value={search.from ?? ''}
              onChange={(e) => set({ from: e.target.value || undefined })}
            />
            <Input
              type="date"
              aria-label="To"
              className="h-9 w-40"
              value={search.to ?? ''}
              onChange={(e) => set({ to: e.target.value || undefined })}
            />
            {search.actorId && (
              <Button size="sm" variant="ghost" onClick={() => set({ actorId: undefined })}>
                Everyone
              </Button>
            )}
          </>
        }
      >
        <ol>
          {cursors.map((before, i) => (
            <AuditChunk
              key={`${filterKey}-${before ?? 'first'}`}
              query={{ ...search, before }}
              last={i === cursors.length - 1}
              onMore={(next) => setCursors((c) => [...c, next])}
              onActor={(actorId) => set({ actorId })}
            />
          ))}
        </ol>
      </Panel>
    </>
  );
}

function AuditChunk({
  query,
  last,
  onMore,
  onActor,
}: {
  query: AuditQuery;
  last: boolean;
  onMore: (next: string) => void;
  onActor: (id: string) => void;
}) {
  const r = useQuery({
    ...adminQueries.audit({ ...query, limit: 50 }),
    placeholderData: undefined,
  });
  if (r.isPending)
    return (
      <li className="p-5">
        <Skeleton className="h-64 rounded-tile" />
      </li>
    );
  if (r.isError)
    return <li className={cn('px-5 py-4 text-md text-danger')}>Couldn’t load the log.</li>;
  const { items, next } = r.data;
  if (!items.length && !query.before)
    return (
      <li>
        <EmptyState
          icon={ScrollText}
          title="Nothing recorded"
          description="No entries match these filters."
          className="m-5"
        />
      </li>
    );
  return (
    <>
      {items.map((a) => (
        <Entry key={a.id} a={a} onActor={onActor} />
      ))}
      {last && next && (
        <li className="flex justify-center p-4">
          <Button size="sm" variant="outline" onClick={() => onMore(next)}>
            Load older
          </Button>
        </li>
      )}
    </>
  );
}

function Entry({ a, onActor }: { a: AuditItem; onActor: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const hasDetail = a.before != null || a.after != null;
  return (
    <li className={surface.divider}>
      <div className="flex items-baseline gap-4 px-5 py-2.5">
        <span className="w-36 shrink-0 text-sm tabular text-ink-muted">{formatDateTime(a.at)}</span>
        <span className="min-w-0 flex-1 text-md">
          {a.actor ? (
            <button
              type="button"
              className="font-medium hover:underline"
              onClick={() => onActor(a.actor!.id)}
            >
              {a.actor.fullName}
            </button>
          ) : (
            <span className="font-medium text-ink-muted">System</span>
          )}{' '}
          {describeAction(a)}
          {a.reason && <span className="text-ink-muted"> · “{a.reason}”</span>}
          <span className="ml-2">
            <Mono className="text-ink-faint">{a.action}</Mono>
          </span>
        </span>
        {a.ip && <Mono className="hidden text-ink-faint lg:inline">{a.ip}</Mono>}
        {hasDetail && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? 'Hide the change' : 'Show the change'}
            className="text-ink-muted hover:text-ink"
            onClick={() => setOpen((o) => !o)}
          >
            <ChevronDown
              className={cn('size-4 transition-transform', open && 'rotate-180')}
              aria-hidden
            />
          </button>
        )}
      </div>
      {open && (
        <div className="grid gap-3 px-5 pb-4 md:grid-cols-2">
          {(['before', 'after'] as const).map((k) => (
            <div key={k}>
              <p className={text.overline}>{k === 'before' ? 'Before' : 'After'}</p>
              <pre className="mt-1 max-h-64 overflow-auto rounded-tile bg-shell p-3 font-mono text-sm">
                {a[k] == null ? '—' : JSON.stringify(a[k], null, 2)}
              </pre>
            </div>
          ))}
        </div>
      )}
    </li>
  );
}
