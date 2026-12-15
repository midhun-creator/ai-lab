import type {
  AdminDepartmentRef,
  AdminPersonRef,
  AdminUserKind,
  AdminUserRow,
  AuditItem,
  FieldError,
} from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Principal } from '../iam/principal.js';
import type { Tx } from '../prisma/prisma.service.js';

/**
 * Who the caller administers. Institution admins see the whole institution; department
 * admins (coordinators) only their departments: anything outside reads as "not found".
 */
export interface AdminScope {
  userId: string;
  institutionId: string;
  full: boolean;
  departmentIds: string[];
}

export function adminScope(p: Principal): AdminScope {
  const full = p.roles.some((r) => r.role === 'INSTITUTION_ADMIN');
  const departmentIds = p.roles
    .filter((r) => r.role === 'DEPARTMENT_ADMIN' && r.scopeType === 'DEPARTMENT')
    .map((r) => r.scopeId);
  if (!full && !departmentIds.length) throw AppError.forbidden('This area is for administrators.');
  return { userId: p.userId, institutionId: p.institutionId, full, departmentIds };
}

export function inScope(s: AdminScope, departmentId: string | null | undefined) {
  return s.full || (!!departmentId && s.departmentIds.includes(departmentId));
}

/** Department filter for queries on a model with `departmentId`. */
export function deptWhere(s: AdminScope): { departmentId?: { in: string[] } } {
  return s.full ? {} : { departmentId: { in: s.departmentIds } };
}

/** Users the caller may see: students of their batches, staff of their departments, admins. */
export function userScopeWhere(s: AdminScope): Prisma.UserWhereInput {
  if (s.full) return { institutionId: s.institutionId };
  const ids = s.departmentIds;
  return {
    institutionId: s.institutionId,
    OR: [
      { studentProfile: { batch: { program: { departmentId: { in: ids } } } } },
      { staffProfile: { departmentId: { in: ids } } },
      { roleAssignments: { some: { role: 'DEPARTMENT_ADMIN', scopeId: { in: ids } } } },
    ],
  };
}

export const userRowInclude = {
  studentProfile: {
    include: { batch: { include: { program: { include: { department: true } } } } },
  },
  staffProfile: { include: { department: true } },
  roleAssignments: { select: { role: true, scopeType: true, scopeId: true } },
  _count: {
    select: { enrolments: { where: { status: 'ACTIVE' } }, courseStaff: true },
  },
} satisfies Prisma.UserInclude;

export type UserRowSource = Prisma.UserGetPayload<{ include: typeof userRowInclude }>;

export function userKind(
  u: Pick<UserRowSource, 'studentProfile' | 'roleAssignments'>,
): AdminUserKind {
  if (u.studentProfile) return 'STUDENT';
  const roles = u.roleAssignments.map((r) => r.role);
  if (roles.includes('TEACHER')) return 'TEACHER';
  if (roles.includes('INSTITUTION_ADMIN') || roles.includes('DEPARTMENT_ADMIN')) return 'ADMIN';
  return 'TEACHER';
}

export const deptRef = (d: { id: string; code: string; name: string }): AdminDepartmentRef => ({
  id: d.id,
  code: d.code,
  name: d.name,
});

export const personRef = (u: {
  id: string;
  fullName: string;
  username: string;
}): AdminPersonRef => ({
  id: u.id,
  fullName: u.fullName,
  username: u.username,
});

export function toUserRow(u: UserRowSource): AdminUserRow {
  const kind = userKind(u);
  const batch = u.studentProfile?.batch ?? null;
  const department = batch
    ? deptRef(batch.program.department)
    : u.staffProfile?.department
      ? deptRef(u.staffProfile.department)
      : null;
  return {
    ...personRef(u),
    email: u.email,
    status: u.status,
    kind,
    number: u.studentProfile?.registrationNo ?? u.staffProfile?.employeeNo ?? null,
    department,
    batch: batch
      ? {
          id: batch.id,
          label: batch.label,
          section: batch.section,
          program: batch.program.code,
          semester: batch.currentSemester,
        }
      : null,
    roles: [...new Set(u.roleAssignments.map((r) => r.role))],
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    courses: kind === 'STUDENT' ? u._count.enrolments : u._count.courseStaff,
  };
}

/** 422 with field errors for usernames, emails and numbers already taken. */
export async function uniqueProblems(
  db: Tx | Prisma.TransactionClient,
  institutionId: string,
  v: { username?: string; email?: string; registrationNo?: string; employeeNo?: string },
  exceptUserId?: string,
): Promise<FieldError[]> {
  const not = exceptUserId ? { not: exceptUserId } : undefined;
  const errors: FieldError[] = [];
  const [username, email, reg, emp] = await Promise.all([
    v.username
      ? db.user.count({
          where: {
            institutionId,
            username: { equals: v.username, mode: 'insensitive' },
            id: not,
          },
        })
      : 0,
    v.email
      ? db.user.count({
          where: { institutionId, email: { equals: v.email, mode: 'insensitive' }, id: not },
        })
      : 0,
    v.registrationNo
      ? db.studentProfile.count({
          where: { institutionId, registrationNo: v.registrationNo, userId: not },
        })
      : 0,
    v.employeeNo
      ? db.staffProfile.count({
          where: { institutionId, employeeNo: v.employeeNo, userId: not },
        })
      : 0,
  ]);
  if (username)
    errors.push({ path: 'username', code: 'taken', message: 'This username is taken.' });
  if (email) errors.push({ path: 'email', code: 'taken', message: 'This email is already used.' });
  if (reg)
    errors.push({
      path: 'registrationNo',
      code: 'taken',
      message: 'Another student has this registration number.',
    });
  if (emp)
    errors.push({
      path: 'employeeNo',
      code: 'taken',
      message: 'Another staff member has this employee ID.',
    });
  return errors;
}

type AuditRow = {
  id: string;
  at: Date;
  action: string;
  actorId: string | null;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
};

/** Audit rows keep only the actor's id (no foreign key: the log outlives accounts). */
export async function toAuditItems(
  db: { user: { findMany: Tx['user']['findMany'] } },
  rows: AuditRow[],
): Promise<AuditItem[]> {
  const ids = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))];
  const actors = ids.length
    ? await db.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, fullName: true, username: true },
      })
    : [];
  const byId = new Map(actors.map((a) => [a.id, a]));
  return rows.map((e) => {
    const actor = e.actorId ? byId.get(e.actorId) : undefined;
    return {
      id: e.id,
      at: e.at.toISOString(),
      action: e.action,
      actor: actor ? personRef(actor) : null,
      entityType: e.entityType,
      entityId: e.entityId,
      ip: e.ip,
      before: e.before ?? null,
      after: e.after ?? null,
      reason: e.reason,
    };
  });
}

/** One CSV cell. Leading = + - @ are neutralised so spreadsheets don't run them as formulas. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
