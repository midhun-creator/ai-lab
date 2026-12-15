import type { AdminUserKind, CreateUserRequest, DepartmentRequest } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { AreaField, FieldGrid, SelectField, TextField, useDraft } from '@/components/admin/forms';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { adminApi, adminQueries, useAdminAction, useAdminRole } from '@/lib/admin';

/** Dialogs opened from more than one admin page. */

const EMPTY = {
  fullName: '',
  username: '',
  email: '',
  phone: '',
  number: '',
  batchId: '',
  departmentId: '',
  designation: '',
  adminScope: 'DEPARTMENT' as 'INSTITUTION' | 'DEPARTMENT',
  password: '',
};

function suggestUsername(name: string) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join('.');
}

export function AddPersonDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const role = useAdminRole();
  const navigate = useNavigate();
  const structure = useQuery({ ...adminQueries.structure(), enabled: open });
  const [kind, setKind] = useState<AdminUserKind>('STUDENT');
  const [f, setF] = useState(EMPTY);
  const [touchedUser, setTouchedUser] = useState(false);
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) =>
    setF((x) => ({ ...x, [k]: v }));
  const action = useAdminAction(
    (b: CreateUserRequest) => adminApi.post<{ id: string }>('/users', b),
    {
      success: 'Account created',
      onDone: (r) => {
        onOpenChange(false);
        setF(EMPTY);
        void navigate({ to: '/admin/people/$userId', params: { userId: r.id } });
      },
    },
  );
  const e = action.errors;
  const batches = (structure.data?.batches ?? []).filter((b) => b.active);
  const departments = structure.data?.departments ?? [];

  const submit = () => {
    const base = {
      fullName: f.fullName,
      username: f.username,
      email: f.email,
      phone: f.phone,
      password: f.password || undefined,
    };
    const body: CreateUserRequest =
      kind === 'STUDENT'
        ? { kind, ...base, registrationNo: f.number, batchId: f.batchId || null }
        : kind === 'TEACHER'
          ? {
              kind,
              ...base,
              employeeNo: f.number,
              departmentId: f.departmentId || null,
              designation: f.designation,
            }
          : {
              kind,
              ...base,
              employeeNo: f.number,
              departmentId: f.departmentId || null,
              designation: f.designation,
              adminScope: role.institution ? f.adminScope : 'DEPARTMENT',
            };
    action.mutate(body);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Add a person"
        description="They sign in with the username or email. Without a password, they set one with “Forgot password”."
        className="max-w-[640px]"
      >
        <form
          className="mt-5 grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            submit();
          }}
        >
          <Segmented
            label="Account type"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'STUDENT', label: 'Student' },
              { value: 'TEACHER', label: 'Teacher' },
              // Admin accounts carry a role: only the Main Admin assigns roles.
              ...(role.institution ? [{ value: 'ADMIN' as const, label: 'Admin' }] : []),
            ]}
          />
          <FieldGrid>
            <TextField
              id="p-name"
              label="Full name"
              value={f.fullName}
              error={e.fullName}
              autoFocus
              onChange={(v) => {
                set('fullName', v);
                if (!touchedUser) set('username', suggestUsername(v));
              }}
            />
            <TextField
              id="p-username"
              label="Username"
              value={f.username}
              error={e.username}
              onChange={(v) => {
                setTouchedUser(true);
                set('username', v);
              }}
            />
            <TextField
              id="p-email"
              label="Email"
              type="email"
              value={f.email}
              error={e.email}
              onChange={(v) => set('email', v)}
            />
            <TextField
              id="p-phone"
              label="Phone (optional)"
              type="tel"
              value={f.phone}
              error={e.phone}
              onChange={(v) => set('phone', v)}
            />
            <TextField
              id="p-number"
              label={kind === 'STUDENT' ? 'Registration number' : 'Employee ID'}
              value={f.number}
              error={kind === 'STUDENT' ? e.registrationNo : e.employeeNo}
              onChange={(v) => set('number', v)}
            />
            {kind === 'STUDENT' ? (
              <SelectField
                id="p-batch"
                label="Class"
                value={f.batchId}
                error={e.batchId}
                onChange={(v) => set('batchId', v)}
              >
                <option value="">{role.institution ? 'Not yet' : 'Choose a class'}</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.programCode} {b.label} {b.section} · Sem {b.currentSemester}
                  </option>
                ))}
              </SelectField>
            ) : (
              <SelectField
                id="p-dept"
                label="Department"
                value={f.departmentId}
                error={e.departmentId}
                onChange={(v) => set('departmentId', v)}
              >
                <option value="">
                  {role.institution && !(kind === 'ADMIN' && f.adminScope === 'DEPARTMENT')
                    ? 'None'
                    : 'Choose a department'}
                </option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </SelectField>
            )}
            {kind !== 'STUDENT' && (
              <TextField
                id="p-desig"
                label="Designation (optional)"
                value={f.designation}
                error={e.designation}
                placeholder="Lecturer"
                onChange={(v) => set('designation', v)}
              />
            )}
            {kind === 'ADMIN' && role.institution && (
              <SelectField
                id="p-scope"
                label="Administers"
                value={f.adminScope}
                onChange={(v) => set('adminScope', v as 'INSTITUTION' | 'DEPARTMENT')}
              >
                <option value="DEPARTMENT">Their department (HOD / Coordinator)</option>
                <option value="INSTITUTION">The whole institution (Main Admin)</option>
              </SelectField>
            )}
            <TextField
              id="p-password"
              label="First password (optional)"
              type="password"
              value={f.password}
              error={e.password}
              hint="Leave empty to let them set it by email."
              onChange={(v) => set('password', v)}
            />
          </FieldGrid>
          <DialogActions>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={action.isPending}>
              Create account
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DepartmentDialog({
  onClose,
  existing,
}: {
  onClose: () => void;
  existing?: {
    id: string;
    name: string;
    code: string;
    description: string;
    email: string;
    phone: string;
  };
}) {
  const navigate = useNavigate();
  const role = useAdminRole();
  const { draft, set } = useDraft<DepartmentRequest>({
    name: existing?.name ?? '',
    code: existing?.code ?? '',
    description: existing?.description ?? '',
    email: existing?.email ?? '',
    phone: existing?.phone ?? '',
  });
  const save = useAdminAction(
    (b: DepartmentRequest) =>
      existing
        ? adminApi.put(`/departments/${existing.id}`, b)
        : adminApi.post<{ id: string }>('/departments', b),
    {
      success: existing ? 'Department saved' : 'Department created',
      onDone: (r) => {
        onClose();
        if (!existing && r && typeof r === 'object' && 'id' in r)
          void navigate({
            to: '/admin/departments/$departmentId',
            params: { departmentId: (r as { id: string }).id },
          });
      },
    },
  );
  const e = save.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={existing ? `Edit ${existing.name}` : 'New department'}
        className="max-w-[600px]"
      >
        <form
          className="mt-5 grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate(draft);
          }}
        >
          <FieldGrid>
            <TextField
              id="d-name"
              label="Name"
              value={draft.name}
              error={e.name}
              autoFocus
              onChange={(v) => set('name', v)}
            />
            <TextField
              id="d-code"
              label="Code"
              value={draft.code}
              error={e.code}
              hint={
                existing && !role.institution
                  ? 'Only the Main Admin changes the code.'
                  : 'Shown on courses and exports, e.g. CHE.'
              }
              onChange={(v) => set('code', v.toUpperCase())}
            />
            <TextField
              id="d-email"
              label="Contact email"
              type="email"
              value={draft.email ?? ''}
              error={e.email}
              onChange={(v) => set('email', v)}
            />
            <TextField
              id="d-phone"
              label="Phone"
              type="tel"
              value={draft.phone ?? ''}
              error={e.phone}
              onChange={(v) => set('phone', v)}
            />
          </FieldGrid>
          <AreaField
            id="d-desc"
            label="About (optional)"
            value={draft.description ?? ''}
            error={e.description}
            onChange={(v) => set('description', v)}
          />
          <DialogActions>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {existing ? 'Save' : 'Create'}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
