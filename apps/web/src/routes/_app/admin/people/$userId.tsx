import type { AdminUserDetail, AssignRoleRequest, UpdateUserRequest } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ArrowRightLeft,
  Ban,
  KeyRound,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Archive,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  Confirm,
  ConsoleHeader,
  DataTable,
  Dot,
  Fact,
  Meter,
  Mono,
  Panel,
  StatusTag,
  Tag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import { FieldGrid, SelectField, TextField, useDraft } from '@/components/admin/forms';
import { describeAction } from '@/components/admin/audit-text';
import { CourseTag } from '@/components/learning/course-tag';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/input';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, surface, text } from '@/design/system';
import { formatDate, formatDateTime } from '@/lib/dates';
import {
  adminApi,
  adminQueries,
  ROLE_LABEL,
  STATUS_LABEL,
  useAdminAction,
  useAdminRole,
} from '@/lib/admin';
import { cn, describeDevice, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/admin/people/$userId')({
  component: PersonPage,
});

function PersonPage() {
  const { userId } = Route.useParams();
  const q = useQuery(adminQueries.user(userId));
  return (
    <QueryView
      query={q}
      skeleton={
        <div className={layout.stack}>
          <Skeleton className="h-40 rounded-card" />
          <Skeleton className="h-96 rounded-card" />
        </div>
      }
    >
      {(u) => <Person u={u} />}
    </QueryView>
  );
}

type StatusChange = {
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  title: string;
  description: string;
  label: string;
};

function Person({ u }: { u: AdminUserDetail }) {
  const [edit, setEdit] = useState(false);
  const [change, setChange] = useState<StatusChange | null>(null);
  const [reason, setReason] = useState('');
  const [signOut, setSignOut] = useState(false);
  const [reset, setReset] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const status = useAdminAction(
    (b: { status: StatusChange['status']; reason: string }) =>
      adminApi.put<{ signedOut: number }>(`/users/${u.id}/status`, b),
    {
      success: (r, v) =>
        v.status === 'ACTIVE'
          ? 'Account reactivated'
          : `Account ${v.status === 'SUSPENDED' ? 'suspended' : 'archived'}; ${r.signedOut} sign-in${r.signedOut === 1 ? '' : 's'} ended`,
      onDone: () => {
        setChange(null);
        setReason('');
      },
    },
  );
  const out = useAdminAction(
    () => adminApi.post<{ signedOut: number }>(`/users/${u.id}/sign-out`),
    {
      success: (r) => `${r.signedOut} sign-in${r.signedOut === 1 ? '' : 's'} ended`,
      onDone: () => setSignOut(false),
    },
  );
  const pwd = useAdminAction(() => adminApi.post(`/users/${u.id}/password-reset`), {
    success: 'Password removed. They set a new one with “Forgot password”.',
    onDone: () => setReset(false),
  });
  const statusLabel = STATUS_LABEL[u.status]!;
  const listSearch = { kind: u.kind };

  return (
    <>
      <ConsoleHeader
        title={u.fullName}
        trail={[{ label: 'People', to: '/admin/people' }, { label: u.fullName }]}
        actions={<StatusTag status={statusLabel} />}
      />
      <div className={cn('stagger', layout.stack)}>
        {/* Identity strip */}
        <section className={cn(surface.cardSolid, 'flex flex-wrap items-center gap-5 p-5')}>
          <UserAvatar name={u.fullName} className="size-14 text-lg" />
          <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
            <Fact label="Username">
              <Mono>{u.username}</Mono>
            </Fact>
            <Fact label="Email">{u.email}</Fact>
            <Fact label={u.kind === 'STUDENT' ? 'Registration no.' : 'Employee ID'}>
              <Mono>{u.number ?? '—'}</Mono>
            </Fact>
            <Fact label="Department">
              {u.department ? `${u.department.code} · ${u.department.name}` : '—'}
            </Fact>
            <Fact label="Last sign-in">
              {u.lastLoginAt ? formatRelative(u.lastLoginAt) : 'Never'}
            </Fact>
          </dl>
          <div className="flex gap-2">
            {u.can.edit && (
              <Button size="sm" variant="outline" onClick={() => setEdit(true)}>
                <Pencil aria-hidden />
                Edit
              </Button>
            )}
            {(u.can.status || u.can.signOut || u.can.edit) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon-sm" variant="outline" aria-label="More actions">
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {u.can.status && u.status !== 'ACTIVE' && (
                    <DropdownMenuItem
                      onSelect={() => status.mutate({ status: 'ACTIVE', reason: '' })}
                    >
                      <RotateCcw aria-hidden />
                      Reactivate
                    </DropdownMenuItem>
                  )}
                  {u.can.status && u.status === 'ACTIVE' && (
                    <DropdownMenuItem
                      onSelect={() =>
                        setChange({
                          status: 'SUSPENDED',
                          title: `Suspend ${u.fullName}?`,
                          label: 'Suspend',
                          description:
                            'They are signed out everywhere and can’t sign in until reactivated. Their records stay.',
                        })
                      }
                    >
                      <Ban aria-hidden />
                      Suspend
                    </DropdownMenuItem>
                  )}
                  {u.can.status && u.status !== 'ARCHIVED' && (
                    <DropdownMenuItem
                      onSelect={() =>
                        setChange({
                          status: 'ARCHIVED',
                          title: `Archive ${u.fullName}?`,
                          label: 'Archive',
                          description:
                            'For people who have left or graduated. They can’t sign in; everything they did stays on record. You can reactivate later.',
                        })
                      }
                    >
                      <Archive aria-hidden />
                      Archive
                    </DropdownMenuItem>
                  )}
                  {u.can.signOut && (
                    <DropdownMenuItem onSelect={() => setSignOut(true)}>
                      <LogOut aria-hidden />
                      Sign out everywhere
                    </DropdownMenuItem>
                  )}
                  {u.can.edit && !u.isSelf && (
                    <DropdownMenuItem onSelect={() => setReset(true)}>
                      <KeyRound aria-hidden />
                      Require a new password
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </section>

        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className={layout.stack}>
            {u.kind === 'STUDENT' ? (
              <>
                <Panel
                  title="Class"
                  actions={
                    u.can.transfer && (
                      <Button size="sm" variant="outline" onClick={() => setTransfer(true)}>
                        <ArrowRightLeft aria-hidden />
                        {u.batch ? 'Move to another class' : 'Put in a class'}
                      </Button>
                    )
                  }
                >
                  {u.batch ? (
                    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <Fact label="Program">{u.batch.program}</Fact>
                      <Fact label="Class">
                        {u.batch.label} · Section {u.batch.section}
                      </Fact>
                      <Fact label="Semester">{u.batch.semester}</Fact>
                      <Fact label="Courses">{u.courses} active</Fact>
                    </dl>
                  ) : (
                    <p className={text.caption}>
                      Not in a class yet: courses can’t be enrolled by class until they are.
                    </p>
                  )}
                  {u.transfers.length > 0 && (
                    <ol className="mt-4 space-y-2 border-t border-line-soft pt-4">
                      {u.transfers.map((t) => (
                        <li key={t.id} className="flex flex-wrap gap-x-2 text-md">
                          <span className="font-medium">
                            {t.from ? `${t.from} → ${t.to}` : `Placed in ${t.to}`}
                          </span>
                          <span className="text-ink-muted">
                            · {t.reason} · {t.by}, {formatDate(t.at)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </Panel>
                <Panel
                  title="Academic history"
                  description="Every course, with attendance and work handed in"
                  flush
                >
                  {u.enrolments.length ? (
                    <DataTable
                      head={
                        <>
                          <Th>Course</Th>
                          <Th>Term</Th>
                          <Th>Attendance</Th>
                          <Th className="text-right">Assignments</Th>
                          <Th className="text-right">Lab verified</Th>
                          <Th>Enrolment</Th>
                        </>
                      }
                    >
                      {u.enrolments.map((e) => (
                        <Tr key={e.courseId}>
                          <Td>
                            <Link
                              to="/admin/teaching/$courseId"
                              params={{ courseId: e.courseId }}
                              className="hover:underline"
                            >
                              <CourseTag course={e.course} />
                            </Link>
                          </Td>
                          <Td className="text-ink-muted">{e.semester}</Td>
                          <Td>
                            <Meter pct={e.attendancePct} />
                          </Td>
                          <Td className="text-right">
                            {e.submitted}/{e.assignments}
                          </Td>
                          <Td className="text-right">
                            {e.verifiedLab}/{e.experiments}
                          </Td>
                          <Td>
                            <StatusTag status={e.status[0] + e.status.slice(1).toLowerCase()} />
                          </Td>
                        </Tr>
                      ))}
                    </DataTable>
                  ) : (
                    <p className={cn('px-5 py-4', text.caption)}>No courses yet.</p>
                  )}
                </Panel>
              </>
            ) : (
              <Panel
                title="Teaching"
                description="Courses, class sizes and work waiting for review"
                flush
              >
                {u.teaching.length ? (
                  <DataTable
                    head={
                      <>
                        <Th>Course</Th>
                        <Th>Term</Th>
                        <Th>Role</Th>
                        <Th className="text-right">Students</Th>
                        <Th className="text-right">Sessions held</Th>
                        <Th className="text-right">To review</Th>
                        <Th>Status</Th>
                      </>
                    }
                  >
                    {u.teaching.map((t) => (
                      <Tr key={t.courseId}>
                        <Td>
                          <Link
                            to="/admin/teaching/$courseId"
                            params={{ courseId: t.courseId }}
                            className="hover:underline"
                          >
                            <CourseTag course={t.course} />
                          </Link>
                        </Td>
                        <Td className="text-ink-muted">{t.semester}</Td>
                        <Td>{t.role === 'TEACHER' ? 'Teacher' : 'Assistant'}</Td>
                        <Td className="text-right">{t.students}</Td>
                        <Td className="text-right">{t.sessionsTaken}</Td>
                        <Td
                          className={cn(
                            'text-right',
                            t.toReview > 20 && 'font-semibold text-warning',
                          )}
                        >
                          {t.toReview}
                        </Td>
                        <Td>
                          <StatusTag status={t.status[0] + t.status.slice(1).toLowerCase()} />
                        </Td>
                      </Tr>
                    ))}
                  </DataTable>
                ) : (
                  <p className={cn('px-5 py-4', text.caption)}>Not teaching any course.</p>
                )}
              </Panel>
            )}
            <Panel
              title="Activity"
              description="What they did, and what was done to their account"
              flush
            >
              <ol>
                {u.activity.map((a) => (
                  <li
                    key={a.id}
                    className={cn('flex items-baseline gap-3 px-5 py-2.5', surface.divider)}
                  >
                    <span className="w-32 shrink-0 text-sm tabular text-ink-muted">
                      {formatDateTime(a.at)}
                    </span>
                    <span className="min-w-0 flex-1 text-md">
                      {a.actor && a.actor.id !== u.id && (
                        <span className="font-medium">{a.actor.fullName} </span>
                      )}
                      {describeAction(a)}
                      {a.reason && <span className="text-ink-muted"> · “{a.reason}”</span>}
                    </span>
                    {a.ip && <Mono className="hidden sm:inline">{a.ip}</Mono>}
                  </li>
                ))}
                {!u.activity.length && (
                  <li className={cn('px-5 py-4', text.caption)}>Nothing recorded yet.</li>
                )}
              </ol>
            </Panel>
          </div>
          <div className={layout.stack}>
            <RolesPanel u={u} />
            <Panel title="Sign-ins" description="Most recent devices" flush>
              <ul>
                {u.sessions.map((s) => (
                  <li
                    key={s.id}
                    className={cn('flex items-center gap-3 px-5 py-3', surface.divider)}
                  >
                    <Dot tone={s.active ? 'ok' : 'off'} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-md">{describeDevice(s.userAgent)}</span>
                      <span className={text.meta}>
                        {s.ip ?? 'unknown address'} · last used {formatRelative(s.lastUsedAt)}
                      </span>
                    </span>
                  </li>
                ))}
                {!u.sessions.length && (
                  <li className={cn('px-5 py-4', text.caption)}>Never signed in.</li>
                )}
              </ul>
            </Panel>
            <Panel title="Account">
              <dl className="grid grid-cols-2 gap-4">
                <Fact label="Created">{formatDate(u.createdAt)}</Fact>
                <Fact label="Phone">{u.phone || '—'}</Fact>
                {u.designation && <Fact label="Designation">{u.designation}</Fact>}
                <Fact label="Previous sign-in">
                  {u.previousLoginAt ? formatDate(u.previousLoginAt) : '—'}
                </Fact>
              </dl>
              <p className={cn('mt-4', text.meta)}>
                <Link to="/admin/people" search={listSearch} className="underline">
                  Back to{' '}
                  {u.kind === 'STUDENT' ? 'students' : u.kind === 'TEACHER' ? 'teachers' : 'admins'}
                </Link>
              </p>
            </Panel>
          </div>
        </div>
      </div>

      {edit && <EditDialog u={u} onClose={() => setEdit(false)} />}
      {transfer && <TransferDialog u={u} onClose={() => setTransfer(false)} />}
      <Confirm
        open={!!change}
        onOpenChange={(o) => !o && setChange(null)}
        title={change?.title ?? ''}
        description={change?.description}
        confirmLabel={change?.label ?? ''}
        danger
        pending={status.isPending}
        onConfirm={() => change && status.mutate({ status: change.status, reason })}
      >
        <div className="mt-5">
          <FormField
            id="reason"
            label="Reason (recorded in the audit log)"
            error={status.errors.reason}
          >
            <Textarea
              id="reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </FormField>
        </div>
      </Confirm>
      <Confirm
        open={signOut}
        onOpenChange={setSignOut}
        title="Sign out everywhere?"
        description="Every device they are signed in on is signed out now. They can sign in again."
        confirmLabel="Sign out"
        pending={out.isPending}
        onConfirm={() => out.mutate(undefined)}
      />
      <Confirm
        open={reset}
        onOpenChange={setReset}
        title="Require a new password?"
        description="Their password is removed and they are signed out. They choose a new one with “Forgot password” (a code to their email). You never see it."
        confirmLabel="Remove password"
        danger
        pending={pwd.isPending}
        onConfirm={() => pwd.mutate(undefined)}
      />
    </>
  );
}

function RolesPanel({ u }: { u: AdminUserDetail }) {
  const role = useAdminRole();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<{ role: AssignRoleRequest['role']; departmentId: string }>({
    role: 'DEPARTMENT_ADMIN',
    departmentId: '',
  });
  const structure = useQuery({ ...adminQueries.structure(), enabled: adding });
  const add = useAdminAction((b: AssignRoleRequest) => adminApi.post(`/users/${u.id}/roles`, b), {
    success: 'Role given',
    onDone: () => setAdding(false),
  });
  const remove = useAdminAction((id: string) => adminApi.del(`/users/${u.id}/roles/${id}`), {
    success: 'Role removed',
  });
  const options = (
    [
      ...(u.kind !== 'STUDENT' ? (['DEPARTMENT_ADMIN', 'TEACHER'] as const) : []),
      ...(role.institution && u.kind !== 'STUDENT' ? (['INSTITUTION_ADMIN'] as const) : []),
    ] as AssignRoleRequest['role'][]
  ).filter((r) => r === 'DEPARTMENT_ADMIN' || !u.roles.includes(r));
  return (
    <Panel
      title="Roles"
      description={u.isSelf ? 'You can’t change your own roles.' : 'What this account may do'}
      actions={
        u.can.roles &&
        options.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Give a role
          </Button>
        )
      }
      flush
    >
      <ul>
        {u.roleAssignments.map((r) => (
          <li key={r.id} className={cn('flex items-center gap-3 px-5 py-3', surface.divider)}>
            <Tag
              tone={
                r.role === 'INSTITUTION_ADMIN'
                  ? 'dark'
                  : r.role === 'DEPARTMENT_ADMIN'
                    ? 'accent'
                    : 'neutral'
              }
            >
              {ROLE_LABEL[r.role]}
            </Tag>
            <span className="min-w-0 flex-1 text-md text-ink-muted">
              {r.department ? `${r.department.code} · ${r.department.name}` : 'Institution'}
              {r.grantedBy && (
                <span className="block text-sm">
                  by {r.grantedBy}, {formatDate(r.createdAt)}
                </span>
              )}
            </span>
            {u.can.roles && r.role !== 'STUDENT' && (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove ${ROLE_LABEL[r.role]}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(r.id)}
              >
                <X aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent
          title="Give a role"
          description="Roles add to what someone can do. Each role is given on its own: an HOD / Coordinator manages enrolment and records in one department; teaching needs the Teacher role."
        >
          <div className="mt-5 grid gap-4">
            <SelectField
              id="role"
              label="Role"
              value={draft.role}
              error={add.errors.role}
              onChange={(v) => setDraft((d) => ({ ...d, role: v as AssignRoleRequest['role'] }))}
            >
              {options.map((o) => (
                <option key={o} value={o}>
                  {ROLE_LABEL[o]}
                </option>
              ))}
            </SelectField>
            {draft.role === 'DEPARTMENT_ADMIN' && (
              <SelectField
                id="role-dept"
                label="Department"
                value={draft.departmentId}
                error={add.errors.departmentId}
                onChange={(v) => setDraft((d) => ({ ...d, departmentId: v }))}
              >
                <option value="">Choose a department</option>
                {(structure.data?.departments ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </SelectField>
            )}
          </div>
          <DialogActions>
            <Button variant="outline" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              disabled={add.isPending}
              onClick={() =>
                add.mutate({
                  role: draft.role,
                  departmentId:
                    draft.role === 'DEPARTMENT_ADMIN' ? draft.departmentId || null : null,
                })
              }
            >
              Give role
            </Button>
          </DialogActions>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function EditDialog({ u, onClose }: { u: AdminUserDetail; onClose: () => void }) {
  const structure = useQuery(adminQueries.structure());
  const { draft, set } = useDraft({
    fullName: u.fullName,
    username: u.username,
    email: u.email,
    phone: u.phone,
    number: u.number ?? '',
    departmentId: u.department?.id ?? '',
    designation: u.designation ?? '',
  });
  const save = useAdminAction((b: UpdateUserRequest) => adminApi.patch(`/users/${u.id}`, b), {
    success: 'Saved',
    onDone: onClose,
  });
  const e = save.errors;
  const student = u.kind === 'STUDENT';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Edit ${u.fullName}`} className="max-w-[640px]">
        <form
          className="mt-5"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate({
              fullName: draft.fullName,
              username: draft.username,
              email: draft.email,
              phone: draft.phone,
              ...(student
                ? { registrationNo: draft.number }
                : {
                    employeeNo: draft.number,
                    departmentId: draft.departmentId || null,
                    designation: draft.designation,
                  }),
            });
          }}
        >
          <FieldGrid>
            <TextField
              id="e-name"
              label="Full name"
              value={draft.fullName}
              error={e.fullName}
              onChange={(v) => set('fullName', v)}
            />
            <TextField
              id="e-username"
              label="Username"
              value={draft.username}
              error={e.username}
              onChange={(v) => set('username', v)}
            />
            <TextField
              id="e-email"
              label="Email"
              type="email"
              value={draft.email}
              error={e.email}
              onChange={(v) => set('email', v)}
            />
            <TextField
              id="e-phone"
              label="Phone"
              type="tel"
              value={draft.phone}
              error={e.phone}
              onChange={(v) => set('phone', v)}
            />
            <TextField
              id="e-number"
              label={student ? 'Registration number' : 'Employee ID'}
              value={draft.number}
              error={student ? e.registrationNo : e.employeeNo}
              onChange={(v) => set('number', v)}
            />
            {!student && (
              <>
                <SelectField
                  id="e-dept"
                  label="Department"
                  value={draft.departmentId}
                  error={e.departmentId}
                  onChange={(v) => set('departmentId', v)}
                >
                  <option value="">None</option>
                  {(structure.data?.departments ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} · {d.name}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  id="e-desig"
                  label="Designation"
                  value={draft.designation}
                  error={e.designation}
                  onChange={(v) => set('designation', v)}
                />
              </>
            )}
          </FieldGrid>
          <DialogActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TransferDialog({ u, onClose }: { u: AdminUserDetail; onClose: () => void }) {
  const structure = useQuery(adminQueries.structure());
  const [batchId, setBatchId] = useState('');
  const [reason, setReason] = useState(u.batch ? '' : 'First class assignment');
  const move = useAdminAction(
    (b: { batchId: string; reason: string }) => adminApi.post(`/users/${u.id}/transfer`, b),
    {
      success: u.batch ? 'Student moved' : 'Student placed in the class',
      onDone: onClose,
    },
  );
  const batches = (structure.data?.batches ?? []).filter((b) => b.active && b.id !== u.batch?.id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={u.batch ? 'Move to another class' : 'Put in a class'}
        description="Course enrolments stay as they are; enrol them in the new class’s courses from Courses and teaching."
      >
        <div className="mt-5 grid gap-4">
          <SelectField
            id="t-batch"
            label="Class"
            value={batchId}
            error={move.errors.batchId}
            onChange={setBatchId}
          >
            <option value="">Choose a class</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.programCode} {b.label} {b.section} · Sem {b.currentSemester} · {b.students}
                {b.capacity ? `/${b.capacity}` : ''} students
              </option>
            ))}
          </SelectField>
          <TextField
            id="t-reason"
            label="Reason"
            value={reason}
            error={move.errors.reason}
            onChange={setReason}
          />
        </div>
        <DialogActions>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={move.isPending || !batchId}
            onClick={() => move.mutate({ batchId, reason })}
          >
            {u.batch ? 'Move' : 'Place'}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
