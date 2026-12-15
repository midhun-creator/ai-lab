import type { AdminUserKind, UserListQuery } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Download, FileUp, UserPlus, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ConsoleHeader,
  DataTable,
  Mono,
  Panel,
  Person,
  SearchBox,
  Select,
  StatusTag,
  Tag,
  Td,
  Th,
  Toolbar,
  Tr,
} from '@/components/admin/console';
import { AddPersonDialog } from '@/components/admin/dialogs';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { text } from '@/design/system';
import { adminApi, adminQueries, downloadExport, ROLE_LABEL, STATUS_LABEL } from '@/lib/admin';
import { cn, formatRelative } from '@/lib/utils';

type Search = {
  kind?: AdminUserKind;
  status?: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  departmentId?: string;
  batchId?: string;
  q?: string;
  page?: number;
  unassigned?: true;
  add?: true;
};

const flag = (v: unknown) =>
  v === true || v === 'true' || v === 1 || v === '1' ? true : undefined;

export const Route = createFileRoute('/_app/admin/people/')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    kind: ['STUDENT', 'TEACHER', 'ADMIN'].includes(s.kind as string)
      ? (s.kind as AdminUserKind)
      : undefined,
    status: ['INVITED', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(s.status as string)
      ? (s.status as Search['status'])
      : undefined,
    departmentId: typeof s.departmentId === 'string' ? s.departmentId : undefined,
    batchId: typeof s.batchId === 'string' ? s.batchId : undefined,
    q: typeof s.q === 'string' ? s.q : undefined,
    page: Number(s.page) > 1 ? Number(s.page) : undefined,
    unassigned: flag(s.unassigned),
    add: flag(s.add),
  }),
  component: PeoplePage,
});

const PAGE = 50;

function PeoplePage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const set = (patch: Partial<Search>) =>
    void navigate({ search: (s) => ({ ...s, page: undefined, ...patch }), replace: true });
  const [q, setQ] = useState(search.q ?? '');
  useEffect(() => {
    const t = setTimeout(() => {
      if ((search.q ?? '') !== q) set({ q: q || undefined });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const query: UserListQuery = {
    kind: search.kind,
    status: search.status,
    departmentId: search.departmentId,
    batchId: search.batchId,
    q: search.q,
    unassigned: search.unassigned ? '1' : undefined,
    page: search.page ?? 1,
    pageSize: PAGE,
  };
  const users = useQuery(adminQueries.users(query));
  const structure = useQuery(adminQueries.structure());
  const departments = structure.data?.departments ?? [];
  const page = search.page ?? 1;

  return (
    <>
      <ConsoleHeader
        title="People"
        trail={[{ label: 'People' }]}
        actions={
          <Toolbar>
            <Button size="sm" onClick={() => set({ add: true })}>
              <UserPlus aria-hidden />
              Add person
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/people/import">
                <FileUp aria-hidden />
                Import CSV
              </Link>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void downloadExport(
                  adminApi.usersPath({ ...query, page: undefined, pageSize: undefined }),
                )
              }
            >
              <Download aria-hidden />
              Export
            </Button>
          </Toolbar>
        }
      />
      <Panel
        flush
        title={
          <Segmented
            label="Who"
            value={search.kind ?? 'ALL'}
            onChange={(v) =>
              set({ kind: v === 'ALL' ? undefined : (v as AdminUserKind), unassigned: undefined })
            }
            options={[
              { value: 'ALL', label: 'Everyone' },
              { value: 'STUDENT', label: 'Students' },
              { value: 'TEACHER', label: 'Teachers' },
              { value: 'ADMIN', label: 'Admins' },
            ]}
          />
        }
        actions={
          <>
            <SearchBox
              value={q}
              onChange={setQ}
              placeholder="Name, username, email or number"
              className="w-72"
            />
            <Select
              label="Status"
              value={search.status ?? ''}
              onChange={(e) => set({ status: (e.target.value || undefined) as Search['status'] })}
            >
              <option value="">Any status</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            {departments.length > 1 && (
              <Select
                label="Department"
                value={search.departmentId ?? ''}
                onChange={(e) => set({ departmentId: e.target.value || undefined })}
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </Select>
            )}
          </>
        }
      >
        {search.unassigned && (
          <p
            className={cn(
              'flex items-center justify-between border-b border-line-soft bg-warning-soft px-5 py-2.5 text-md text-warning',
            )}
          >
            Showing{' '}
            {search.kind === 'TEACHER'
              ? 'teachers without a department'
              : 'students without a class'}
            <button
              type="button"
              className="font-medium underline"
              onClick={() => set({ unassigned: undefined })}
            >
              Show all
            </button>
          </p>
        )}
        <QueryView query={users} skeleton={<Skeleton className="m-5 h-96 rounded-tile" />}>
          {(r) =>
            r.rows.length ? (
              <>
                <DataTable
                  head={
                    <>
                      <Th>Name</Th>
                      <Th>Number</Th>
                      <Th>Department</Th>
                      <Th>Class</Th>
                      <Th>Roles</Th>
                      <Th>Status</Th>
                      <Th className="text-right">Courses</Th>
                      <Th>Last sign-in</Th>
                    </>
                  }
                >
                  {r.rows.map((u) => (
                    <Tr key={u.id}>
                      <Td>
                        <Person
                          name={u.fullName}
                          sub={u.email}
                          to="/admin/people/$userId"
                          params={{ userId: u.id }}
                        />
                      </Td>
                      <Td>
                        <Mono>{u.number ?? '—'}</Mono>
                      </Td>
                      <Td>{u.department?.code ?? <span className="text-ink-faint">—</span>}</Td>
                      <Td>
                        {u.batch ? (
                          <span>
                            {u.batch.program} {u.batch.label} {u.batch.section}
                            <span className="text-ink-muted"> · S{u.batch.semester}</span>
                          </span>
                        ) : (
                          <span className="text-ink-faint">—</span>
                        )}
                      </Td>
                      <Td>
                        <span className="flex flex-wrap gap-1">
                          {u.roles.map((role) => (
                            <Tag
                              key={role}
                              tone={
                                role === 'INSTITUTION_ADMIN'
                                  ? 'dark'
                                  : role === 'DEPARTMENT_ADMIN'
                                    ? 'accent'
                                    : 'neutral'
                              }
                            >
                              {ROLE_LABEL[role] ?? role}
                            </Tag>
                          ))}
                        </span>
                      </Td>
                      <Td>
                        <StatusTag status={STATUS_LABEL[u.status]!} />
                      </Td>
                      <Td className="text-right">{u.courses}</Td>
                      <Td className="text-ink-muted">
                        {u.lastLoginAt ? formatRelative(u.lastLoginAt) : 'Never'}
                      </Td>
                    </Tr>
                  ))}
                </DataTable>
                <footer className="flex items-center justify-between border-t border-line-soft px-5 py-3">
                  <span className={text.meta}>
                    {(page - 1) * PAGE + 1}–{(page - 1) * PAGE + r.rows.length} of {r.total}
                  </span>
                  <span className="flex gap-2">
                    <Button
                      size="icon-sm"
                      variant="outline"
                      aria-label="Previous page"
                      disabled={page <= 1}
                      onClick={() => void navigate({ search: (s) => ({ ...s, page: page - 1 }) })}
                    >
                      <ChevronLeft aria-hidden />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      aria-label="Next page"
                      disabled={page * PAGE >= r.total}
                      onClick={() => void navigate({ search: (s) => ({ ...s, page: page + 1 }) })}
                    >
                      <ChevronRight aria-hidden />
                    </Button>
                  </span>
                </footer>
              </>
            ) : (
              <EmptyState
                icon={UsersRound}
                title="No one here"
                description="No account matches these filters."
                className="m-5"
              />
            )
          }
        </QueryView>
      </Panel>
      <AddPersonDialog open={!!search.add} onOpenChange={(o) => set({ add: o || undefined })} />
    </>
  );
}
