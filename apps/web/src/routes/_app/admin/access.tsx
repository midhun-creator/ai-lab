import type { AdminAccess, InstitutionSettings } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Check, Minus, ShieldOff } from 'lucide-react';
import { Fragment } from 'react';
import {
  ConsoleHeader,
  DataTable,
  Panel,
  Person,
  StatusTag,
  Tag,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import { NumberField, SwitchRow, useDraft } from '@/components/admin/forms';
import { Button } from '@/components/ui/button';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { adminApi, adminQueries, ROLE_LABEL, STATUS_LABEL, useAdminAction } from '@/lib/admin';
import { cn, formatRelative } from '@/lib/utils';

export const Route = createFileRoute('/_app/admin/access')({
  component: AccessPage,
});

function AccessPage() {
  const q = useQuery(adminQueries.access());
  return (
    <>
      <ConsoleHeader title="Access and roles" trail={[{ label: 'Access and roles' }]} />
      <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
        {(a) => <Access a={a} />}
      </QueryView>
    </>
  );
}

function SaveBar({
  dirty,
  pending,
  onSave,
  onReset,
}: {
  dirty: boolean;
  pending: boolean;
  onSave: () => void;
  onReset: () => void;
}) {
  if (!dirty) return null;
  return (
    <div className="mt-4 flex justify-end gap-2 border-t border-line-soft pt-4">
      <Button size="sm" variant="ghost" onClick={onReset}>
        Undo
      </Button>
      <Button size="sm" disabled={pending} onClick={onSave}>
        Save changes
      </Button>
    </div>
  );
}

const STUDENT_FLAGS: {
  key: keyof InstitutionSettings['access']['student'];
  label: string;
  description: string;
}[] = [
  { key: 'aiTutor', label: 'AI tutor', description: 'Hints and explanations in labs and courses.' },
  {
    key: 'codeExecution',
    label: 'Run code in labs',
    description: 'Off: students write code but can’t run it.',
  },
  {
    key: 'directMessages',
    label: 'Message teachers directly',
    description: 'Course discussions stay on either way.',
  },
  {
    key: 'questionPapers',
    label: 'Question paper library',
    description: 'Past papers shared by the institution.',
  },
];
const TEACHER_FLAGS: {
  key: keyof InstitutionSettings['access']['teacher'];
  label: string;
  description: string;
}[] = [
  {
    key: 'createCourses',
    label: 'Create their own courses',
    description: 'Off: only the Main Admin creates courses and assigns teachers.',
  },
  { key: 'createExams', label: 'Create exams', description: 'Timed, proctored assessments.' },
  {
    key: 'runIntegrity',
    label: 'Run similarity checks',
    description: 'Compare submissions for copied work.',
  },
];

function Access({ a }: { a: AdminAccess }) {
  const policy = useDraft(a.policy);
  const security = useDraft(a.security);
  const savePolicy = useAdminAction(
    (v: InstitutionSettings['access']) => adminApi.put('/institution/settings/access', v),
    { success: 'Access saved; it applies now' },
  );
  const saveSecurity = useAdminAction(
    (v: InstitutionSettings['security']) => adminApi.put('/institution/settings/security', v),
    { success: 'Security policy saved' },
  );
  const groups = [...new Set(a.matrix.map((m) => m.group))];
  const roles = ['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER', 'STUDENT'];
  const e = saveSecurity.errors;

  return (
    <div className={cn('stagger', layout.stack)}>
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel
          title="What students can use"
          description={
            a.canEdit
              ? 'Turned off here, the app hides it and the server refuses it.'
              : 'Set by the Main Admin.'
          }
        >
          <div className="grid">
            {STUDENT_FLAGS.map((f) => (
              <SwitchRow
                key={f.key}
                id={`s-${f.key}`}
                label={f.label}
                description={f.description}
                disabled={!a.canEdit}
                checked={policy.draft.student[f.key]}
                onChange={(v) => policy.set('student', { ...policy.draft.student, [f.key]: v })}
              />
            ))}
          </div>
          <h3 className={cn('mt-6 mb-1', text.overline)}>What teachers can do</h3>
          <div className="grid">
            {TEACHER_FLAGS.map((f) => (
              <SwitchRow
                key={f.key}
                id={`t-${f.key}`}
                label={f.label}
                description={f.description}
                disabled={!a.canEdit}
                checked={policy.draft.teacher[f.key]}
                onChange={(v) => policy.set('teacher', { ...policy.draft.teacher, [f.key]: v })}
              />
            ))}
          </div>
          <SaveBar
            dirty={policy.dirty}
            pending={savePolicy.isPending}
            onReset={policy.reset}
            onSave={() => savePolicy.mutate(policy.draft)}
          />
        </Panel>

        <div className={layout.stack}>
          <Panel
            title="Passwords and sign-in"
            description="New and changed passwords must meet this; existing ones keep working."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                id="pw-min"
                label="Minimum length"
                min={8}
                max={64}
                disabled={!a.canEdit}
                value={security.draft.passwordMinLength}
                error={e.passwordMinLength}
                onChange={(v) => security.set('passwordMinLength', v ?? 8)}
              />
              <NumberField
                id="sess"
                label="Stay signed in for (days)"
                min={1}
                max={90}
                disabled={!a.canEdit}
                value={security.draft.sessionDays}
                error={e.sessionDays}
                hint="Counted from the last time the device was used."
                onChange={(v) => security.set('sessionDays', v ?? 14)}
              />
            </div>
            <div className="mt-2 grid">
              <SwitchRow
                id="pw-num"
                label="Require a number"
                description="At least one digit."
                disabled={!a.canEdit}
                checked={security.draft.passwordRequireNumber}
                onChange={(v) => security.set('passwordRequireNumber', v)}
              />
              <SwitchRow
                id="pw-case"
                label="Require upper and lower case"
                description="At least one of each."
                disabled={!a.canEdit}
                checked={security.draft.passwordRequireMixedCase}
                onChange={(v) => security.set('passwordRequireMixedCase', v)}
              />
            </div>
            <SaveBar
              dirty={security.dirty}
              pending={saveSecurity.isPending}
              onReset={security.reset}
              onSave={() => saveSecurity.mutate(security.draft)}
            />
          </Panel>

          <Panel
            title="What administrators never do"
            description="Built in; no setting changes it."
          >
            <ul className="grid gap-2 text-md">
              {[
                'Grade work, release marks or change a teacher’s grading.',
                'Submit work, take exams or use the AI tutor for anyone.',
                'Read private conversations between people.',
                'See or set anyone’s password: people set their own by email.',
                'Delete the audit log: it is append-only.',
                'Change their own roles or status, or remove the last Main Admin.',
                'HOD / Coordinators: act outside their department, assign roles, or create, run or staff courses.',
                'Main Admins: teach, grade or take attendance (that needs a Teacher role and a course).',
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <ShieldOff className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      <Panel title="Administrators" description="Everyone with access to this console" flush>
        <DataTable
          head={
            <>
              <Th>Name</Th>
              <Th>Administers</Th>
              <Th>Status</Th>
              <Th>Last sign-in</Th>
            </>
          }
        >
          {a.admins.map((p) => (
            <Tr key={p.id}>
              <Td>
                <Person
                  name={p.fullName}
                  sub={p.email}
                  to="/admin/people/$userId"
                  params={{ userId: p.id }}
                />
              </Td>
              <Td>
                {p.scope === 'INSTITUTION' ? (
                  <Tag tone="dark">Whole institution</Tag>
                ) : (
                  <span className="flex flex-wrap gap-1">
                    {p.departments.map((d) => (
                      <Tag key={d.id} tone="accent">
                        {d.code}
                      </Tag>
                    ))}
                  </span>
                )}
              </Td>
              <Td>
                <StatusTag status={STATUS_LABEL[p.status]!} />
              </Td>
              <Td className="text-ink-muted">
                {p.lastLoginAt ? formatRelative(p.lastLoginAt) : 'Never'}
              </Td>
            </Tr>
          ))}
        </DataTable>
      </Panel>

      <Panel
        title="Permissions by role"
        description="Fixed by the platform. Give someone a role on their page in People."
        flush
      >
        <DataTable
          head={
            <>
              <Th>Permission</Th>
              {roles.map((r) => (
                <Th key={r} className="text-center">
                  {ROLE_LABEL[r]}
                </Th>
              ))}
            </>
          }
        >
          {groups.map((g) => (
            <Fragment key={g}>
              <tr>
                <td
                  colSpan={roles.length + 1}
                  className={cn('bg-shell px-5 py-1.5', text.overline)}
                >
                  {g}
                </td>
              </tr>
              {a.matrix
                .filter((m) => m.group === g)
                .map((m) => (
                  <Tr key={m.permission}>
                    <Td>
                      <code className="text-sm">{m.permission}</code>
                    </Td>
                    {roles.map((r) => (
                      <Td key={r} className="text-center">
                        {m.roles[r] ? (
                          <Check className="inline size-4 text-success" aria-label="Yes" />
                        ) : (
                          <Minus className="inline size-4 text-ink-faint" aria-label="No" />
                        )}
                      </Td>
                    ))}
                  </Tr>
                ))}
            </Fragment>
          ))}
        </DataTable>
      </Panel>
    </div>
  );
}
