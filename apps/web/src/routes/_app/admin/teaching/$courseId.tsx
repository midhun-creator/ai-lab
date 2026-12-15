import type { AdminCourseDetail, AdminEnrolRequest } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ArrowRightLeft, Archive, Send, UserPlus, UsersRound, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Confirm,
  ConsoleHeader,
  DataTable,
  Fact,
  Mono,
  Panel,
  Person,
  SearchBox,
  Select,
  StatusTag,
  Tag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import { SelectField } from '@/components/admin/forms';
import { CourseTag } from '@/components/learning/course-tag';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { adminApi, adminQueries, useAdminAction } from '@/lib/admin';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/admin/teaching/$courseId')({
  component: CoursePage,
});

const label = (s: string) => s[0] + s.slice(1).toLowerCase();

function CoursePage() {
  const { courseId } = Route.useParams();
  const q = useQuery(adminQueries.course(courseId));
  return (
    <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
      {(c) => <Course c={c} />}
    </QueryView>
  );
}

type EnrolmentStatus = AdminCourseDetail['enrolments'][number]['status'];

function Course({ c }: { c: AdminCourseDetail }) {
  const [staff, setStaff] = useState<'TEACHER' | 'ASSISTANT' | null>(null);
  const [reassign, setReassign] = useState<string | null>(null);
  const [enrol, setEnrol] = useState(false);
  const [archive, setArchive] = useState(false);
  const [q, setQ] = useState('');
  const status = useAdminAction(
    (s: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') =>
      adminApi.put(`/courses/${c.id}/status`, { status: s }),
    {
      success: (_, s) =>
        s === 'PUBLISHED'
          ? 'Course published: students see it now'
          : s === 'ARCHIVED'
            ? 'Course archived'
            : 'Course back to draft',
      onDone: () => setArchive(false),
    },
  );
  const remove = useAdminAction(
    (userId: string) => adminApi.del(`/courses/${c.id}/staff/${userId}`),
    { success: 'Removed from the course' },
  );
  const enrolment = useAdminAction(
    (v: { userId: string; status: EnrolmentStatus }) =>
      adminApi.put(`/courses/${c.id}/enrolments/${v.userId}`, { status: v.status }),
    { success: 'Enrolment updated' },
  );
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? c.enrolments.filter((e) =>
          `${e.student.fullName} ${e.student.username} ${e.student.registrationNo ?? ''}`
            .toLowerCase()
            .includes(t),
        )
      : c.enrolments;
  }, [c.enrolments, q]);
  const archived = c.status === 'ARCHIVED';
  const people = [
    ...c.teachers.map((t) => ({ ...t, role: 'TEACHER' as const })),
    ...c.assistants.map((t) => ({ ...t, role: 'ASSISTANT' as const })),
  ];

  return (
    <>
      <ConsoleHeader
        title={c.title}
        trail={[{ label: 'Courses and teaching', to: '/admin/teaching' }, { label: c.code }]}
        actions={
          <div className="flex items-center gap-2">
            <StatusTag status={label(c.status)} />
            {c.canManage && c.status === 'DRAFT' && (
              <Button
                size="sm"
                disabled={status.isPending}
                onClick={() => status.mutate('PUBLISHED')}
              >
                <Send aria-hidden />
                Publish
              </Button>
            )}
            {c.canManage && c.status === 'PUBLISHED' && (
              <Button size="sm" variant="outline" onClick={() => setArchive(true)}>
                <Archive aria-hidden />
                Archive
              </Button>
            )}
            {c.canManage && archived && (
              <Button
                size="sm"
                variant="outline"
                disabled={status.isPending}
                onClick={() => status.mutate('DRAFT')}
              >
                Restore as draft
              </Button>
            )}
          </div>
        }
      />
      <div className={cn('stagger', layout.stack)}>
        <section className={cn(surface.cardSolid, 'flex flex-wrap items-center gap-6 p-5')}>
          <CourseTag course={c} />
          <dl className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4">
            <Fact label="Department">{c.department.name}</Fact>
            <Fact label="Term">{c.semester}</Fact>
            <Fact label="Students">{c.students} active</Fact>
            <Fact label="Staff">{people.length}</Fact>
          </dl>
        </section>

        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_380px]">
          <Panel
            title="Students"
            description="Admins enrol and withdraw; marks and work stay with the teacher"
            actions={
              <>
                <SearchBox
                  value={q}
                  onChange={setQ}
                  placeholder="Find a student"
                  className="w-56"
                />
                {c.canEnrol && !archived && (
                  <Button size="sm" onClick={() => setEnrol(true)}>
                    <UsersRound aria-hidden />
                    Enrol
                  </Button>
                )}
              </>
            }
            flush
          >
            {rows.length ? (
              <DataTable
                className="max-h-[600px] overflow-y-auto"
                head={
                  <>
                    <Th>Student</Th>
                    <Th>Reg. no.</Th>
                    <Th>Class</Th>
                    <Th>Since</Th>
                    <Th>Enrolment</Th>
                  </>
                }
              >
                {rows.map((e) => (
                  <Tr key={e.student.id}>
                    <Td>
                      <Person
                        name={e.student.fullName}
                        sub={e.student.username}
                        to="/admin/people/$userId"
                        params={{ userId: e.student.id }}
                      />
                    </Td>
                    <Td>
                      <Mono>{e.student.registrationNo ?? '—'}</Mono>
                    </Td>
                    <Td>{e.student.batch ?? '—'}</Td>
                    <Td className="text-ink-muted">{formatDate(e.enrolledAt)}</Td>
                    <Td>
                      {archived ? (
                        <StatusTag status={label(e.status)} />
                      ) : (
                        <Select
                          label={`Enrolment of ${e.student.fullName}`}
                          value={e.status}
                          disabled={!c.canEnrol || enrolment.isPending}
                          onChange={(ev) =>
                            enrolment.mutate({
                              userId: e.student.id,
                              status: ev.target.value as EnrolmentStatus,
                            })
                          }
                        >
                          <option value="ACTIVE">Active</option>
                          <option value="SUSPENDED">Suspended</option>
                          <option value="WITHDRAWN">Withdrawn</option>
                          <option value="COMPLETED">Completed</option>
                        </Select>
                      )}
                    </Td>
                  </Tr>
                ))}
              </DataTable>
            ) : (
              <p className={cn('px-5 py-4', text.caption)}>
                {q ? 'No student matches.' : 'No students enrolled yet.'}
              </p>
            )}
          </Panel>

          <Panel
            title="Teaching staff"
            description={
              c.canManage
                ? 'Who teaches and assists'
                : 'Who teaches and assists. Set by the Main Admin.'
            }
            actions={
              c.canManage &&
              !archived && (
                <Button size="sm" variant="outline" onClick={() => setStaff('TEACHER')}>
                  <UserPlus aria-hidden />
                  Add
                </Button>
              )
            }
            flush
          >
            <ul>
              {people.map((t) => (
                <li key={t.id} className={cn('flex items-center gap-3 px-5 py-3', surface.divider)}>
                  <div className="min-w-0 flex-1">
                    <Person
                      name={t.fullName}
                      sub={t.username}
                      to="/admin/people/$userId"
                      params={{ userId: t.id }}
                    />
                  </div>
                  <Tag tone={t.role === 'TEACHER' ? 'accent' : 'neutral'}>
                    {t.role === 'TEACHER' ? 'Teacher' : 'Assistant'}
                  </Tag>
                  {c.canManage && !archived && (
                    <>
                      {t.role === 'TEACHER' && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Hand ${t.fullName}'s teaching to someone else`}
                          onClick={() => setReassign(t.id)}
                        >
                          <ArrowRightLeft aria-hidden />
                        </Button>
                      )}
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Remove ${t.fullName}`}
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(t.id)}
                      >
                        <X aria-hidden />
                      </Button>
                    </>
                  )}
                </li>
              ))}
              {!people.length && (
                <li className={cn('px-5 py-4 text-md text-warning')}>
                  No teacher yet: the course can’t be published.
                </li>
              )}
            </ul>
          </Panel>
        </div>
      </div>

      {staff && <StaffDialog c={c} onClose={() => setStaff(null)} />}
      {reassign && <ReassignDialog c={c} fromUserId={reassign} onClose={() => setReassign(null)} />}
      {enrol && <EnrolDialog c={c} onClose={() => setEnrol(false)} />}
      <Confirm
        open={archive}
        onOpenChange={setArchive}
        title={`Archive ${c.code}?`}
        description="The course becomes read-only. Students keep their record of it; nobody can submit or change anything."
        confirmLabel="Archive"
        danger
        pending={status.isPending}
        onConfirm={() => status.mutate('ARCHIVED')}
      />
    </>
  );
}

function useTeachers() {
  return useQuery(adminQueries.users({ kind: 'TEACHER', status: 'ACTIVE', pageSize: 200 }));
}

function StaffDialog({ c, onClose }: { c: AdminCourseDetail; onClose: () => void }) {
  const teachers = useTeachers();
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<'TEACHER' | 'ASSISTANT'>('TEACHER');
  const add = useAdminAction(
    (b: { userId: string; role: 'TEACHER' | 'ASSISTANT' }) =>
      adminApi.post(`/courses/${c.id}/staff`, b),
    {
      success: 'Added to the course',
      onDone: onClose,
    },
  );
  const taken = new Set([...c.teachers, ...c.assistants].map((t) => t.id));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Add staff to ${c.code}`}>
        <div className="mt-5 grid gap-4">
          <Segmented
            label="As"
            value={role}
            onChange={setRole}
            options={[
              { value: 'TEACHER', label: 'Teacher' },
              { value: 'ASSISTANT', label: 'Assistant' },
            ]}
          />
          <SelectField
            id="staff"
            label="Person"
            value={userId}
            error={add.errors.userId}
            onChange={setUserId}
          >
            <option value="">Choose a teacher</option>
            {(teachers.data?.rows ?? [])
              .filter((t) => !taken.has(t.id))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName} {t.department ? `· ${t.department.code}` : ''} · {t.courses} course
                  {t.courses === 1 ? '' : 's'}
                </option>
              ))}
          </SelectField>
        </div>
        <DialogActions>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!userId || add.isPending} onClick={() => add.mutate({ userId, role })}>
            Add
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

function ReassignDialog({
  c,
  fromUserId,
  onClose,
}: {
  c: AdminCourseDetail;
  fromUserId: string;
  onClose: () => void;
}) {
  const teachers = useTeachers();
  const from = c.teachers.find((t) => t.id === fromUserId);
  const [toUserId, setTo] = useState('');
  const move = useAdminAction(
    (b: { fromUserId: string; toUserId: string }) => adminApi.post(`/courses/${c.id}/reassign`, b),
    {
      success: 'Teaching handed over',
      onDone: onClose,
    },
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Hand over teaching"
        description={`${from?.fullName ?? 'This teacher'} leaves ${c.code}; the new teacher takes over its classes, work to review and messages from now on. Past grading stays signed by who did it.`}
      >
        <div className="mt-5">
          <SelectField
            id="to"
            label="New teacher"
            value={toUserId}
            error={move.errors.toUserId}
            onChange={setTo}
          >
            <option value="">Choose a teacher</option>
            {(teachers.data?.rows ?? [])
              .filter((t) => t.id !== fromUserId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName} {t.department ? `· ${t.department.code}` : ''} · {t.courses} course
                  {t.courses === 1 ? '' : 's'}
                </option>
              ))}
          </SelectField>
        </div>
        <DialogActions>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!toUserId || move.isPending}
            onClick={() => move.mutate({ fromUserId, toUserId })}
          >
            Hand over
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

function EnrolDialog({ c, onClose }: { c: AdminCourseDetail; onClose: () => void }) {
  const [mode, setMode] = useState<'batch' | 'people'>(c.batches.length ? 'batch' : 'people');
  const [batchId, setBatchId] = useState(c.batches[0]?.id ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const students = useQuery({
    ...adminQueries.users({
      kind: 'STUDENT',
      status: 'ACTIVE',
      departmentId: c.department.id,
      q: q || undefined,
      pageSize: 100,
    }),
    enabled: mode === 'people',
  });
  const enrolled = new Set(
    c.enrolments.filter((e) => e.status === 'ACTIVE').map((e) => e.student.id),
  );
  const run = useAdminAction(
    (b: AdminEnrolRequest) =>
      adminApi.post<{ added: number; alreadyEnrolled: number }>(`/courses/${c.id}/enrolments`, b),
    {
      success: (r) =>
        `${r.added} enrolled${r.alreadyEnrolled ? `, ${r.alreadyEnrolled} already were` : ''}`,
      onDone: onClose,
    },
  );
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Enrol students in ${c.code}`} className="max-w-[640px]">
        <div className="mt-5 grid gap-4">
          <Segmented
            label="How"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'batch', label: 'A whole class' },
              { value: 'people', label: 'Pick students' },
            ]}
          />
          {mode === 'batch' ? (
            <SelectField
              id="en-batch"
              label="Class"
              value={batchId}
              error={run.errors.batchId}
              onChange={setBatchId}
            >
              {!c.batches.length && <option value="">No active class in this department</option>}
              {c.batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </SelectField>
          ) : (
            <div className="grid gap-2">
              <SearchBox value={q} onChange={setQ} placeholder="Name or registration number" />
              <ul className="max-h-72 overflow-y-auto rounded-tile border border-line">
                {(students.data?.rows ?? []).map((s) => {
                  const already = enrolled.has(s.id);
                  return (
                    <li key={s.id} className={surface.divider}>
                      <label
                        className={cn(
                          'flex items-center gap-3 px-3 py-2 text-md',
                          already ? 'text-ink-faint' : 'cursor-pointer hover:bg-shell',
                        )}
                      >
                        <input
                          type="checkbox"
                          disabled={already}
                          checked={already || picked.has(s.id)}
                          onChange={() => toggle(s.id)}
                          className="size-4 accent-accent"
                        />
                        <span className="min-w-0 flex-1 truncate">{s.fullName}</span>
                        <Mono>{s.number ?? ''}</Mono>
                        {already && <span className={text.meta}>enrolled</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        <DialogActions>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={run.isPending || (mode === 'batch' ? !batchId : picked.size === 0)}
            onClick={() =>
              run.mutate(
                mode === 'batch'
                  ? { batchId, studentIds: [] }
                  : { batchId: null, studentIds: [...picked] },
              )
            }
          >
            {mode === 'batch' ? 'Enrol the class' : `Enrol ${picked.size || ''}`.trim()}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
