import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowUpRight, ChevronRight, FileUp, Plus, UserPlus } from 'lucide-react';
import {
  ConsoleHeader,
  DataTable,
  Dot,
  Ledger,
  Mono,
  Panel,
  StatusTag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import { describeAction } from '@/components/admin/audit-text';
import { Button } from '@/components/ui/button';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { adminQueries, useAdminRole } from '@/lib/admin';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/admin/')({
  component: AdminOverviewPage,
});

function AdminOverviewPage() {
  const q = useQuery(adminQueries.overview());
  const role = useAdminRole();
  return (
    <>
      <ConsoleHeader
        title={role.institution ? 'Institution overview' : 'Department overview'}
        actions={
          <div className="flex gap-2">
            <Button asChild size="sm">
              <Link to="/admin/people" search={{ add: true }}>
                <UserPlus aria-hidden />
                Add person
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/people/import">
                <FileUp aria-hidden />
                Import CSV
              </Link>
            </Button>
          </div>
        }
      />
      <QueryView
        query={q}
        skeleton={
          <div className={layout.stack}>
            <Skeleton className="h-28 rounded-card" />
            <Skeleton className="h-96 rounded-card" />
          </div>
        }
      >
        {(o) => (
          <div className={cn('stagger', layout.stack)}>
            <Ledger
              items={[
                {
                  label: 'Students',
                  value: o.counts.students,
                  to: '/admin/people',
                  search: { kind: 'STUDENT' },
                },
                {
                  label: 'Teachers',
                  value: o.counts.teachers,
                  to: '/admin/people',
                  search: { kind: 'TEACHER' },
                },
                { label: 'Administrators', value: o.counts.admins, to: '/admin/access' },
                { label: 'Courses running', value: o.counts.courses, to: '/admin/teaching' },
                {
                  label: 'Classes',
                  value: o.counts.batches,
                  to: '/admin/structure',
                  search: { tab: 'classes' },
                },
                { label: 'Signed in today', value: o.counts.activeToday, hint: 'last 24 hours' },
              ]}
            />
            <div className={cn('grid gap-5 2xl:grid-cols-[minmax(0,1fr)_380px]')}>
              <div className={layout.stack}>
                <Panel
                  title="Needs attention"
                  description={
                    o.attention.length ? 'Gaps in setup that stop people working' : undefined
                  }
                  flush
                >
                  {o.attention.length ? (
                    <ul>
                      {o.attention.map((a) => (
                        <li key={a.key} className={surface.divider}>
                          <a
                            href={a.to}
                            className="flex items-center gap-4 px-5 py-3 transition-colors duration-[var(--dur-micro)] hover:bg-surface-hover"
                          >
                            <Dot tone={a.key === 'suspended' ? 'bad' : 'warn'} />
                            <span className="flex-1 text-md">{a.label}</span>
                            <span className="text-lg font-semibold tabular">{a.count}</span>
                            <ChevronRight className="size-4 text-ink-faint" aria-hidden />
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={cn('flex items-center gap-3 px-5 py-4', text.caption)}>
                      <Dot tone="ok" /> Everything is set up: every class has a teacher, every
                      student a class.
                    </p>
                  )}
                </Panel>
                <Panel
                  title="Departments"
                  actions={
                    role.institution && (
                      <Button asChild size="sm" variant="outline">
                        <Link to="/admin/departments" search={{ add: true }}>
                          <Plus aria-hidden />
                          New department
                        </Link>
                      </Button>
                    )
                  }
                  flush
                >
                  <DataTable
                    head={
                      <>
                        <Th>Code</Th>
                        <Th>Department</Th>
                        <Th className="text-right">Students</Th>
                        <Th className="text-right">Teachers</Th>
                        <Th className="text-right">Courses</Th>
                        <Th>Status</Th>
                      </>
                    }
                  >
                    {o.departments.map((d) => (
                      <Tr key={d.id}>
                        <Td>
                          <Mono>{d.code}</Mono>
                        </Td>
                        <Td>
                          <Link
                            to="/admin/departments/$departmentId"
                            params={{ departmentId: d.id }}
                            className="font-medium hover:underline"
                          >
                            {d.name}
                          </Link>
                        </Td>
                        <Td className="text-right">{d.students}</Td>
                        <Td className="text-right">{d.teachers}</Td>
                        <Td className="text-right">{d.courses}</Td>
                        <Td>
                          <StatusTag status={d.active ? 'Active' : 'Inactive'} />
                        </Td>
                      </Tr>
                    ))}
                  </DataTable>
                </Panel>
              </div>
              <div className={layout.stack}>
                {o.health && (
                  <Panel
                    title="System"
                    actions={
                      <Button asChild size="icon-sm" variant="outline" aria-label="Open System">
                        <Link to="/admin/system">
                          <ArrowUpRight aria-hidden />
                        </Link>
                      </Button>
                    }
                  >
                    <p className="flex items-center gap-3 text-md">
                      <Dot
                        tone={
                          o.health.status === 'ok'
                            ? 'ok'
                            : o.health.status === 'degraded'
                              ? 'warn'
                              : 'bad'
                        }
                        className="size-2.5"
                      />
                      {o.health.status === 'ok'
                        ? `All ${o.health.checks} services answer`
                        : `Not answering: ${o.health.failing.join(', ')}`}
                    </p>
                    {o.maintenance && (
                      <p className={cn('mt-2', text.meta)}>
                        Maintenance is on: only administrators can sign in.
                      </p>
                    )}
                  </Panel>
                )}
                <Panel
                  title="Recent activity"
                  actions={
                    <Button asChild size="sm" variant="ghost">
                      <Link to="/admin/audit">Audit log</Link>
                    </Button>
                  }
                  flush
                >
                  <ol className="py-1">
                    {o.recent.map((a) => (
                      <li key={a.id} className="flex gap-3 px-5 py-2.5">
                        <Dot tone="off" className="mt-2" />
                        <div className="min-w-0 text-md">
                          <p className="truncate">
                            <span className="font-medium">{a.actor?.fullName ?? 'Someone'}</span>{' '}
                            <span className="text-ink-muted">{describeAction(a)}</span>
                          </p>
                          <p className={text.meta}>{formatRelative(a.at)}</p>
                        </div>
                      </li>
                    ))}
                    {!o.recent.length && (
                      <li className={cn('px-5 py-3', text.caption)}>Nothing yet.</li>
                    )}
                  </ol>
                </Panel>
              </div>
            </div>
          </div>
        )}
      </QueryView>
    </>
  );
}
