import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Building2, Plus } from 'lucide-react';
import {
  ConsoleHeader,
  DataTable,
  Mono,
  Panel,
  StatusTag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import { DepartmentDialog } from '@/components/admin/dialogs';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { adminQueries, useAdminRole } from '@/lib/admin';

export const Route = createFileRoute('/_app/admin/departments/')({
  validateSearch: (s: Record<string, unknown>): { add?: true } => ({
    add: s.add === true || s.add === 'true' || s.add === 1 || s.add === '1' ? true : undefined,
  }),
  component: DepartmentsPage,
});

function DepartmentsPage() {
  const q = useQuery(adminQueries.departments());
  const role = useAdminRole();
  const { add } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const setAdd = (o: boolean) => void navigate({ search: { add: o || undefined }, replace: true });
  return (
    <>
      <ConsoleHeader
        title="Departments"
        trail={[{ label: 'Departments' }]}
        actions={
          role.institution && (
            <Button size="sm" onClick={() => setAdd(true)}>
              <Plus aria-hidden />
              New department
            </Button>
          )
        }
      />
      <Panel flush>
        <QueryView query={q} skeleton={<Skeleton className="m-5 h-72 rounded-tile" />}>
          {(rows) =>
            rows.length ? (
              <DataTable
                head={
                  <>
                    <Th>Code</Th>
                    <Th>Department</Th>
                    <Th>HOD / Coordinators</Th>
                    <Th className="text-right">Programs</Th>
                    <Th className="text-right">Students</Th>
                    <Th className="text-right">Teachers</Th>
                    <Th className="text-right">Courses</Th>
                    <Th>Status</Th>
                  </>
                }
              >
                {rows.map((d) => (
                  <Tr key={d.id} className={d.active ? undefined : 'text-ink-muted'}>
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
                    <Td className="whitespace-normal">
                      {d.coordinators.length ? (
                        d.coordinators.map((c) => c.fullName).join(', ')
                      ) : (
                        <span className="text-warning">None yet</span>
                      )}
                    </Td>
                    <Td className="text-right">{d.programs}</Td>
                    <Td className="text-right">{d.students}</Td>
                    <Td className="text-right">{d.teachers}</Td>
                    <Td className="text-right">{d.courses}</Td>
                    <Td>
                      <StatusTag status={d.active ? 'Active' : 'Inactive'} />
                    </Td>
                  </Tr>
                ))}
              </DataTable>
            ) : (
              <EmptyState
                icon={Building2}
                title="No departments yet"
                description="Create the first department to add programs, classes and courses."
                className="m-5"
              />
            )
          }
        </QueryView>
      </Panel>
      {add && <DepartmentDialog onClose={() => setAdd(false)} />}
    </>
  );
}
