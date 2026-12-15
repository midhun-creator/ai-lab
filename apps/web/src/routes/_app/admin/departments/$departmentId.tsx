import type { AdminDepartmentDetail } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Pencil, Power, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import {
  Confirm,
  ConsoleHeader,
  DataTable,
  Ledger,
  Mono,
  Panel,
  Person,
  StatusTag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import { DepartmentDialog } from '@/components/admin/dialogs';
import { CourseTag } from '@/components/learning/course-tag';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { SelectField } from '@/components/admin/forms';
import { layout, surface, text } from '@/design/system';
import {
  adminApi,
  adminQueries,
  LEVEL_LABEL,
  STATUS_LABEL,
  useAdminAction,
  useAdminRole,
} from '@/lib/admin';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/admin/departments/$departmentId')({
  component: DepartmentPage,
});

function DepartmentPage() {
  const { departmentId } = Route.useParams();
  const q = useQuery(adminQueries.department(departmentId));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
      {(d) => <Department d={d} />}
    </QueryView>
  );
}

type Tab = 'teachers' | 'students' | 'courses' | 'programs';

function Department({ d }: { d: AdminDepartmentDetail }) {
  const role = useAdminRole();
  const [edit, setEdit] = useState(false);
  const [toggle, setToggle] = useState(false);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<Tab>('teachers');
  const active = useAdminAction(
    (on: boolean) => adminApi.put(`/departments/${d.id}/active`, { active: on }),
    {
      success: (_, on) => (on ? 'Department reactivated' : 'Department deactivated'),
      onDone: () => setToggle(false),
    },
  );
  const remove = useAdminAction(
    (userId: string) => adminApi.del(`/departments/${d.id}/coordinators/${userId}`),
    {
      success: 'HOD / Coordinator removed',
    },
  );

  return (
    <>
      <ConsoleHeader
        title={d.name}
        trail={[{ label: 'Departments', to: '/admin/departments' }, { label: d.code }]}
        actions={
          <div className="flex items-center gap-2">
            <StatusTag status={d.active ? 'Active' : 'Inactive'} />
            {d.canEdit && (
              <Button size="sm" variant="outline" onClick={() => setEdit(true)}>
                <Pencil aria-hidden />
                Edit
              </Button>
            )}
            {role.institution && (
              <Button
                size="sm"
                variant={d.active ? 'danger' : 'outline'}
                onClick={() => (d.active ? setToggle(true) : active.mutate(true))}
              >
                <Power aria-hidden />
                {d.active ? 'Deactivate' : 'Reactivate'}
              </Button>
            )}
          </div>
        }
      />
      <div className={cn('stagger', layout.stack)}>
        <Ledger
          items={[
            { label: 'Students', value: d.students },
            { label: 'Teachers', value: d.teachers },
            { label: 'Classes', value: d.stats.batches },
            { label: 'Courses running', value: d.stats.activeCourses },
            {
              label: 'Attendance',
              value: d.stats.attendancePct === null ? '—' : `${d.stats.attendancePct}%`,
              hint: 'published courses',
            },
            {
              label: 'Lab verified',
              value: d.stats.verifiedLab,
              hint: `${d.stats.submissions} assignments handed in`,
            },
          ]}
        />
        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_360px]">
          <Panel
            flush
            title={
              <Segmented
                label="Show"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'teachers', label: `Teachers · ${d.teachersList.length}` },
                  { value: 'students', label: `Students · ${d.studentsList.length}` },
                  { value: 'courses', label: `Courses · ${d.coursesList.length}` },
                  { value: 'programs', label: `Programs · ${d.programList.length}` },
                ]}
              />
            }
          >
            {tab === 'teachers' || tab === 'students' ? (
              <DataTable
                className="max-h-[560px] overflow-y-auto"
                head={
                  <>
                    <Th>Name</Th>
                    <Th>Number</Th>
                    {tab === 'students' && <Th>Class</Th>}
                    <Th className="text-right">Courses</Th>
                    <Th>Status</Th>
                  </>
                }
              >
                {(tab === 'teachers' ? d.teachersList : d.studentsList).map((u) => (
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
                    {tab === 'students' && (
                      <Td>
                        {u.batch ? `${u.batch.program} ${u.batch.label} ${u.batch.section}` : '—'}
                      </Td>
                    )}
                    <Td className="text-right">{u.courses}</Td>
                    <Td>
                      <StatusTag status={STATUS_LABEL[u.status]!} />
                    </Td>
                  </Tr>
                ))}
              </DataTable>
            ) : tab === 'courses' ? (
              <DataTable
                head={
                  <>
                    <Th>Course</Th>
                    <Th>Term</Th>
                    <Th>Teachers</Th>
                    <Th className="text-right">Students</Th>
                    <Th>Status</Th>
                  </>
                }
              >
                {d.coursesList.map((c) => (
                  <Tr key={c.id}>
                    <Td>
                      <Link
                        to="/admin/teaching/$courseId"
                        params={{ courseId: c.id }}
                        className="hover:underline"
                      >
                        <CourseTag course={c} />
                      </Link>
                    </Td>
                    <Td className="text-ink-muted">{c.semester}</Td>
                    <Td className="whitespace-normal">
                      {c.teachers.map((t) => t.fullName).join(', ') || (
                        <span className="text-warning">No teacher</span>
                      )}
                    </Td>
                    <Td className="text-right">{c.students}</Td>
                    <Td>
                      <StatusTag status={c.status[0] + c.status.slice(1).toLowerCase()} />
                    </Td>
                  </Tr>
                ))}
              </DataTable>
            ) : (
              <DataTable
                head={
                  <>
                    <Th>Code</Th>
                    <Th>Program</Th>
                    <Th>Level</Th>
                    <Th className="text-right">Semesters</Th>
                    <Th className="text-right">Classes</Th>
                    <Th className="text-right">Students</Th>
                  </>
                }
              >
                {d.programList.map((p) => (
                  <Tr key={p.id}>
                    <Td>
                      <Mono>{p.code}</Mono>
                    </Td>
                    <Td>{p.name}</Td>
                    <Td>{LEVEL_LABEL[p.level]}</Td>
                    <Td className="text-right">{p.durationSemesters}</Td>
                    <Td className="text-right">{p.batches}</Td>
                    <Td className="text-right">{p.students}</Td>
                  </Tr>
                ))}
              </DataTable>
            )}
          </Panel>
          <div className={layout.stack}>
            <Panel
              title="HOD / Coordinators"
              description="Staff who manage enrolment and department records. Set by the Main Admin."
              actions={
                d.canManageCoordinators && (
                  <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                    <UserPlus aria-hidden />
                    Add
                  </Button>
                )
              }
              flush
            >
              <ul>
                {d.coordinators.map((c) => (
                  <li
                    key={c.id}
                    className={cn('flex items-center gap-3 px-5 py-3', surface.divider)}
                  >
                    <div className="min-w-0 flex-1">
                      <Person
                        name={c.fullName}
                        sub={c.username}
                        to="/admin/people/$userId"
                        params={{ userId: c.id }}
                      />
                    </div>
                    {d.canManageCoordinators && (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Remove ${c.fullName}`}
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(c.id)}
                      >
                        <X aria-hidden />
                      </Button>
                    )}
                  </li>
                ))}
                {!d.coordinators.length && (
                  <li className={cn('px-5 py-4', text.caption)}>No HOD or coordinator yet.</li>
                )}
              </ul>
            </Panel>
            <Panel title="Contact">
              <dl className="grid gap-3 text-md">
                <div>
                  <dt className={text.overline}>Email</dt>
                  <dd>{d.email || '—'}</dd>
                </div>
                <div>
                  <dt className={text.overline}>Phone</dt>
                  <dd>{d.phone || '—'}</dd>
                </div>
                {d.description && (
                  <div>
                    <dt className={text.overline}>About</dt>
                    <dd className="text-ink-muted">{d.description}</dd>
                  </div>
                )}
              </dl>
            </Panel>
          </div>
        </div>
      </div>
      {edit && <DepartmentDialog existing={d} onClose={() => setEdit(false)} />}
      {adding && <CoordinatorDialog d={d} onClose={() => setAdding(false)} />}
      <Confirm
        open={toggle}
        onOpenChange={setToggle}
        title={`Deactivate ${d.name}?`}
        description="No new programs, classes, courses or staff can be added to it. Everything already there keeps working and stays on record."
        confirmLabel="Deactivate"
        danger
        pending={active.isPending}
        onConfirm={() => active.mutate(false)}
      />
    </>
  );
}

function CoordinatorDialog({ d, onClose }: { d: AdminDepartmentDetail; onClose: () => void }) {
  const teachers = useQuery(
    adminQueries.users({ kind: 'TEACHER', status: 'ACTIVE', pageSize: 200 }),
  );
  const [userId, setUserId] = useState('');
  const add = useAdminAction(
    (id: string) => adminApi.post(`/departments/${d.id}/coordinators`, { userId: id }),
    {
      success: 'HOD / Coordinator added',
      onDone: onClose,
    },
  );
  const taken = new Set(d.coordinators.map((c) => c.id));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Add an HOD / Coordinator"
        description="They keep teaching and also run this department in the admin console."
      >
        <div className="mt-5">
          <SelectField
            id="coord"
            label="Teacher"
            value={userId}
            error={add.errors.userId}
            onChange={setUserId}
          >
            <option value="">Choose a teacher</option>
            {(teachers.data?.rows ?? [])
              .filter((t) => !taken.has(t.id))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName} {t.department ? `· ${t.department.code}` : ''}
                </option>
              ))}
          </SelectField>
        </div>
        <DialogActions>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!userId || add.isPending} onClick={() => add.mutate(userId)}>
            Add HOD / Coordinator
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
