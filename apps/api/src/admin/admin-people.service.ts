import { Injectable } from '@nestjs/common';
import {
  type AdminEnrolment,
  type AdminExport,
  type AdminTeachingRow,
  type AdminUserDetail,
  type AdminUserPage,
  type AssignRoleSchema,
  CreateUserSchema,
  ErrorCode,
  type FieldError,
  type ImportResult,
  type ImportSchema,
  type Permission,
  type SetUserStatusSchema,
  type TransferSchema,
  type UpdateUserSchema,
  type UserListQuerySchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PolicyService } from '../iam/policy.service.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { courseRef } from '../teaching/class-data.js';
import {
  type AdminScope,
  adminScope,
  dateOnly,
  deptRef,
  inScope,
  toAuditItems,
  toCsv,
  toUserRow,
  uniqueProblems,
  type UserRowSource,
  userKind,
  userRowInclude,
  userScopeWhere,
} from './admin-common.js';

type Out<T extends z.ZodType> = z.output<T>;
type CreateUser = Out<typeof CreateUserSchema>;

const ADMIN_ROLES = ['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN'] as const;

/**
 * Student, teacher and administrator accounts (admin → People). Every change is audited.
 * Guard rails (docs/permissions.md): nobody changes their own status or roles; department
 * admins act only inside their departments and never grant institution admin; the last
 * active institution admin cannot be removed; suspending or archiving signs the person out.
 */
@Injectable()
export class AdminPeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly policy: PolicyService,
    private readonly passwords: PasswordService,
    private readonly settings: SettingsService,
  ) {}

  /* ───────────── helpers ───────────── */

  private can(p: Principal, perm: Permission, departmentId: string | null) {
    return this.policy.can(p, perm, { departmentId });
  }

  private assertCan(p: Principal, perm: Permission, departmentId: string | null, what?: string) {
    if (!this.can(p, perm, departmentId)) throw AppError.forbidden(what);
  }

  /** The department an account belongs to, for scope checks. */
  private departmentOf(u: UserRowSource): string | null {
    return (
      u.studentProfile?.batch?.program.departmentId ??
      u.staffProfile?.departmentId ??
      u.roleAssignments.find((r) => r.role === 'DEPARTMENT_ADMIN')?.scopeId ??
      null
    );
  }

  private async visible(s: AdminScope, id: string) {
    const u = await this.prisma.user.findFirst({
      where: { id, ...userScopeWhere(s) },
      include: userRowInclude,
    });
    if (!u) throw AppError.notFound('Account');
    return u;
  }

  private async batchInScope(s: AdminScope, batchId: string, path = 'batchId') {
    const b = await this.prisma.batch.findFirst({
      where: {
        id: batchId,
        archivedAt: null,
        program: { department: { institutionId: s.institutionId } },
      },
      include: { program: true },
    });
    if (!b || !inScope(s, b.program.departmentId))
      throw AppError.validation([{ path, code: 'invalid', message: 'Pick an active class.' }]);
    return b;
  }

  private async departmentInScope(s: AdminScope, departmentId: string, path = 'departmentId') {
    const d = await this.prisma.department.findFirst({
      where: { id: departmentId, institutionId: s.institutionId, archivedAt: null },
    });
    if (!d || !inScope(s, d.id))
      throw AppError.validation([{ path, code: 'invalid', message: 'Pick an active department.' }]);
    return d;
  }

  /** Revokes every sign-in; the person must sign in again (and can't if not active). */
  private async signOutAll(tx: Tx, userId: string, exceptSessionId?: string) {
    const r = await tx.userSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    await tx.user.update({ where: { id: userId }, data: { authVersion: { increment: 1 } } });
    return r.count;
  }

  private async otherActiveInstitutionAdmins(institutionId: string, exceptUserId: string) {
    return this.prisma.user.count({
      where: {
        institutionId,
        id: { not: exceptUserId },
        status: 'ACTIVE',
        roleAssignments: { some: { role: 'INSTITUTION_ADMIN', scopeType: 'INSTITUTION' } },
      },
    });
  }

  private lastAdminError() {
    return new AppError(
      ErrorCode.CONFLICT,
      'This is the last active institution administrator. Make someone else an administrator first.',
    );
  }

  private async hashIfGiven(institutionId: string, password: string | undefined) {
    if (!password) return null;
    await this.settings.assertPassword(institutionId, password, 'password');
    return this.passwords.hash(password);
  }

  /* ───────────── list and detail ───────────── */

  async list(p: Principal, q: Out<typeof UserListQuerySchema>): Promise<AdminUserPage> {
    const s = adminScope(p);
    this.assertCan(p, 'user.read', s.departmentIds[0] ?? null);
    const and: Prisma.UserWhereInput[] = [userScopeWhere(s)];
    if (q.kind === 'STUDENT') and.push({ studentProfile: { isNot: null } });
    if (q.kind === 'TEACHER')
      and.push({ studentProfile: null, roleAssignments: { some: { role: 'TEACHER' } } });
    if (q.kind === 'ADMIN')
      and.push({ roleAssignments: { some: { role: { in: [...ADMIN_ROLES] } } } });
    if (q.status) and.push({ status: q.status });
    if (q.batchId) and.push({ studentProfile: { batchId: q.batchId } });
    if (q.unassigned)
      and.push(
        q.kind === 'STUDENT'
          ? { studentProfile: { batchId: null } }
          : { staffProfile: { departmentId: null }, studentProfile: null },
      );
    if (q.departmentId)
      and.push({
        OR: [
          { studentProfile: { batch: { program: { departmentId: q.departmentId } } } },
          { staffProfile: { departmentId: q.departmentId } },
        ],
      });
    if (q.q) {
      const t = q.q;
      and.push({
        OR: [
          { fullName: { contains: t, mode: 'insensitive' } },
          { username: { contains: t, mode: 'insensitive' } },
          { email: { contains: t, mode: 'insensitive' } },
          { studentProfile: { registrationNo: { contains: t, mode: 'insensitive' } } },
          { staffProfile: { employeeNo: { contains: t, mode: 'insensitive' } } },
        ],
      });
    }
    const where = { AND: and };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: userRowInclude,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { rows: rows.map(toUserRow), total, page: q.page, pageSize: q.pageSize };
  }

  async detail(p: Principal, id: string): Promise<AdminUserDetail> {
    const s = adminScope(p);
    const u = await this.visible(s, id);
    const dept = this.departmentOf(u);
    const kind = userKind(u);
    const [full, sessions, transfers, activity, enrolments, teaching] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id },
        select: {
          phone: true,
          createdAt: true,
          previousLoginAt: true,
          roleAssignments: {
            include: { grantor: { select: { fullName: true } } },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      this.prisma.userSession.findMany({
        where: { userId: id },
        orderBy: { lastUsedAt: 'desc' },
        take: 8,
      }),
      this.prisma.batchTransfer.findMany({
        where: { studentId: id },
        include: {
          from: { include: { program: true } },
          to: { include: { program: true } },
          by: { select: { fullName: true } },
        },
        orderBy: { at: 'desc' },
      }),
      this.prisma.auditEvent.findMany({
        where: { OR: [{ actorId: id }, { entityType: 'user', entityId: id }] },
        orderBy: { at: 'desc' },
        take: 30,
      }),
      kind === 'STUDENT' ? this.enrolmentsOf(id) : Promise.resolve([]),
      kind !== 'STUDENT' ? this.teachingOf(id) : Promise.resolve([]),
    ]);
    const depts = await this.prisma.department.findMany({
      where: { id: { in: full.roleAssignments.map((r) => r.scopeId) } },
    });
    const isSelf = id === p.userId;
    const now = new Date();
    return {
      ...toUserRow(u),
      phone: full.phone,
      designation: u.staffProfile?.designation ?? null,
      createdAt: full.createdAt.toISOString(),
      previousLoginAt: full.previousLoginAt?.toISOString() ?? null,
      roleAssignments: full.roleAssignments
        .filter((r) => r.scopeType !== 'COURSE')
        .map((r) => {
          const d = depts.find((x) => x.id === r.scopeId);
          return {
            id: r.id,
            role: r.role,
            scope: r.scopeType as 'INSTITUTION' | 'DEPARTMENT',
            department: r.scopeType === 'DEPARTMENT' && d ? deptRef(d) : null,
            grantedBy: r.grantor?.fullName ?? null,
            createdAt: r.createdAt.toISOString(),
          };
        }),
      sessions: sessions.map((x) => ({
        id: x.id,
        userAgent: x.userAgent,
        ip: x.ip,
        createdAt: x.createdAt.toISOString(),
        lastUsedAt: x.lastUsedAt.toISOString(),
        expiresAt: x.expiresAt.toISOString(),
        active: !x.revokedAt && !x.rotatedAt && x.expiresAt > now,
      })),
      enrolments,
      teaching,
      transfers: transfers.map((t) => ({
        id: t.id,
        from: t.from ? `${t.from.program.code} ${t.from.label} ${t.from.section}` : null,
        to: `${t.to.program.code} ${t.to.label} ${t.to.section}`,
        reason: t.reason,
        by: t.by.fullName,
        at: t.at.toISOString(),
      })),
      activity: await toAuditItems(this.prisma, activity),
      can: {
        edit: this.can(p, 'user.update', dept),
        status: !isSelf && this.can(p, 'user.suspend', dept),
        roles: !isSelf && this.can(p, 'role.assign', dept),
        transfer: kind === 'STUDENT' && this.can(p, 'batch.manage', dept),
        signOut: this.can(p, 'user.suspend', dept),
      },
      isSelf,
    };
  }

  /** A student's academic history: every course with attendance and work done. */
  private async enrolmentsOf(userId: string): Promise<AdminEnrolment[]> {
    const rows = await this.prisma.courseEnrolment.findMany({
      where: { userId },
      include: { course: { include: { semester: { include: { academicYear: true } } } } },
      orderBy: { enrolledAt: 'desc' },
    });
    const courseIds = rows.map((r) => r.courseId);
    if (!courseIds.length) return [];
    const [marks, activities, submissions, labs] = await Promise.all([
      this.prisma.attendanceMark.findMany({
        where: { studentId: userId, session: { courseId: { in: courseIds } } },
        select: { status: true, session: { select: { courseId: true } } },
      }),
      this.prisma.activity.findMany({
        where: {
          courseId: { in: courseIds },
          status: 'PUBLISHED',
          type: { in: ['ASSIGNMENT', 'EXPERIMENT'] },
        },
        select: { courseId: true, type: true },
      }),
      this.prisma.submission.findMany({
        where: {
          studentId: userId,
          status: { not: 'DRAFT' },
          assignment: { activity: { courseId: { in: courseIds } } },
        },
        select: { assignment: { select: { activity: { select: { courseId: true } } } } },
      }),
      this.prisma.labSubmission.findMany({
        where: {
          studentId: userId,
          status: 'VERIFIED',
          experiment: { activity: { courseId: { in: courseIds } } },
        },
        select: { experiment: { select: { activity: { select: { courseId: true } } } } },
      }),
    ]);
    return rows.map((r) => {
      const m = marks.filter((x) => x.session.courseId === r.courseId);
      const present = m.filter((x) => x.status !== 'ABSENT').length;
      return {
        courseId: r.courseId,
        course: courseRef(r.course),
        semester: `${r.course.semester.label} · ${r.course.semester.academicYear.label}`,
        status: r.status,
        enrolledAt: r.enrolledAt.toISOString(),
        attendancePct: m.length ? Math.round((present / m.length) * 100) : null,
        submitted: submissions.filter((x) => x.assignment.activity.courseId === r.courseId).length,
        assignments: activities.filter((a) => a.courseId === r.courseId && a.type === 'ASSIGNMENT')
          .length,
        verifiedLab: labs.filter((x) => x.experiment.activity.courseId === r.courseId).length,
        experiments: activities.filter((a) => a.courseId === r.courseId && a.type === 'EXPERIMENT')
          .length,
      };
    });
  }

  /** A teacher's courses with class size, sessions taken and work waiting. */
  async teachingOf(userId: string): Promise<AdminTeachingRow[]> {
    const rows = await this.prisma.courseStaff.findMany({
      where: { userId },
      include: {
        course: {
          include: {
            semester: { include: { academicYear: true } },
            _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
          },
        },
      },
    });
    return Promise.all(
      rows.map(async (r) => {
        const [sessionsTaken, subs, labs] = await Promise.all([
          this.prisma.classSession.count({
            where: { courseId: r.courseId, takenAt: { not: null } },
          }),
          this.prisma.submission.count({
            where: { status: 'SUBMITTED', assignment: { activity: { courseId: r.courseId } } },
          }),
          this.prisma.labSubmission.count({
            where: {
              status: { in: ['SUBMITTED', 'IN_REVIEW'] },
              experiment: { activity: { courseId: r.courseId } },
            },
          }),
        ]);
        return {
          courseId: r.courseId,
          course: courseRef(r.course),
          semester: `${r.course.semester.label} · ${r.course.semester.academicYear.label}`,
          role: r.role,
          status: r.course.status,
          students: r.course._count.enrolments,
          sessionsTaken,
          toReview: subs + labs,
        };
      }),
    );
  }

  /* ───────────── create ───────────── */

  /** Validates scope and uniqueness; returns the department the account will belong to. */
  private async checkCreate(
    p: Principal,
    s: AdminScope,
    b: CreateUser,
    path = '',
  ): Promise<{ departmentId: string | null; errors: FieldError[] }> {
    const pre = (f: string) => (path ? `${path}.${f}` : f);
    let departmentId: string | null = null;
    const errors: FieldError[] = [];
    if (b.kind === 'STUDENT') {
      if (b.batchId)
        departmentId = (await this.batchInScope(s, b.batchId, pre('batchId'))).program.departmentId;
      else if (!s.full)
        errors.push({
          path: pre('batchId'),
          code: 'required',
          message: 'Pick a class for the student.',
        });
    } else {
      if (b.departmentId)
        departmentId = (await this.departmentInScope(s, b.departmentId, pre('departmentId'))).id;
      else if (!s.full || (b.kind === 'ADMIN' && b.adminScope === 'DEPARTMENT'))
        errors.push({ path: pre('departmentId'), code: 'required', message: 'Pick a department.' });
    }
    if (b.kind === 'ADMIN' && b.adminScope === 'INSTITUTION' && !s.full)
      throw AppError.forbidden(
        'Only institution administrators can create institution administrators.',
      );
    const perm: Permission = b.kind === 'ADMIN' ? 'role.assign' : 'user.create';
    if (!errors.length) this.assertCan(p, perm, departmentId);
    errors.push(
      ...(
        await uniqueProblems(this.prisma, s.institutionId, {
          username: b.username,
          email: b.email,
          registrationNo: b.kind === 'STUDENT' ? b.registrationNo : undefined,
          employeeNo: b.kind !== 'STUDENT' ? b.employeeNo : undefined,
        })
      ).map((e) => ({ ...e, path: pre(e.path) })),
    );
    return { departmentId, errors };
  }

  private async insert(tx: Tx, s: AdminScope, b: CreateUser, passwordHash: string | null) {
    const user = await tx.user.create({
      data: {
        institutionId: s.institutionId,
        username: b.username,
        email: b.email,
        fullName: b.fullName,
        phone: b.phone,
        passwordHash,
        status: 'ACTIVE',
      },
    });
    const role = (
      r: 'INSTITUTION_ADMIN' | 'DEPARTMENT_ADMIN' | 'TEACHER' | 'STUDENT',
      scopeId: string,
      dept = false,
    ) =>
      tx.roleAssignment.create({
        data: {
          userId: user.id,
          role: r,
          scopeType: dept ? 'DEPARTMENT' : 'INSTITUTION',
          scopeId,
          grantedBy: s.userId,
        },
      });
    if (b.kind === 'STUDENT') {
      await tx.studentProfile.create({
        data: {
          userId: user.id,
          institutionId: s.institutionId,
          registrationNo: b.registrationNo,
          batchId: b.batchId,
        },
      });
      await role('STUDENT', s.institutionId);
    } else {
      await tx.staffProfile.create({
        data: {
          userId: user.id,
          institutionId: s.institutionId,
          employeeNo: b.employeeNo,
          departmentId: b.departmentId,
          designation: b.designation || null,
        },
      });
      if (b.kind === 'TEACHER') await role('TEACHER', s.institutionId);
      else if (b.adminScope === 'INSTITUTION') await role('INSTITUTION_ADMIN', s.institutionId);
      else await role('DEPARTMENT_ADMIN', b.departmentId!, true);
    }
    return user;
  }

  async create(p: Principal, b: CreateUser, meta: RequestMeta) {
    const s = adminScope(p);
    const { errors } = await this.checkCreate(p, s, b);
    if (errors.length) throw AppError.validation(errors);
    const hash = await this.hashIfGiven(s.institutionId, b.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await this.insert(tx, s, b, hash);
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: 'user.created',
          entityType: 'user',
          entityId: u.id,
          after: {
            kind: b.kind,
            username: b.username,
            email: b.email,
            ...(b.kind === 'ADMIN' ? { adminScope: b.adminScope } : {}),
            passwordSet: !!hash,
          },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return u;
    });
    return { id: user.id };
  }

  /* ───────────── update ───────────── */

  async update(p: Principal, id: string, b: Out<typeof UpdateUserSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    const u = await this.visible(s, id);
    this.assertCan(p, 'user.update', this.departmentOf(u));
    const errors = await uniqueProblems(
      this.prisma,
      s.institutionId,
      {
        username: b.username !== u.username ? b.username : undefined,
        email: b.email !== u.email ? b.email : undefined,
        registrationNo: u.studentProfile ? b.registrationNo : undefined,
        employeeNo: u.staffProfile ? b.employeeNo : undefined,
      },
      id,
    );
    if (b.departmentId !== undefined && u.staffProfile && b.departmentId)
      await this.departmentInScope(s, b.departmentId);
    if (b.departmentId === null && u.staffProfile && !s.full)
      errors.push({ path: 'departmentId', code: 'required', message: 'Pick a department.' });
    if (errors.length) throw AppError.validation(errors);

    const before = {
      fullName: u.fullName,
      email: u.email,
      username: u.username,
      registrationNo: u.studentProfile?.registrationNo,
      employeeNo: u.staffProfile?.employeeNo,
      departmentId: u.staffProfile?.departmentId,
      designation: u.staffProfile?.designation,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          fullName: b.fullName,
          email: b.email,
          username: b.username,
          phone: b.phone,
        },
      });
      if (u.studentProfile && b.registrationNo)
        await tx.studentProfile.update({
          where: { userId: id },
          data: { registrationNo: b.registrationNo },
        });
      if (u.staffProfile)
        await tx.staffProfile.update({
          where: { userId: id },
          data: {
            employeeNo: b.employeeNo,
            departmentId: b.departmentId,
            designation: b.designation === undefined ? undefined : b.designation || null,
          },
        });
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: 'user.updated',
          entityType: 'user',
          entityId: id,
          before: JSON.parse(JSON.stringify(before)),
          after: JSON.parse(JSON.stringify(b)),
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
  }

  /* ───────────── status and sign-in ───────────── */

  async setStatus(p: Principal, id: string, b: Out<typeof SetUserStatusSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    if (id === p.userId)
      throw AppError.forbidden('You can’t change the status of your own account.');
    const u = await this.visible(s, id);
    this.assertCan(p, 'user.suspend', this.departmentOf(u));
    if (u.status === b.status) return { status: u.status, signedOut: 0 };
    const isInstAdmin = u.roleAssignments.some((r) => r.role === 'INSTITUTION_ADMIN');
    if (isInstAdmin && !s.full)
      throw AppError.forbidden('Only institution administrators can change another administrator.');
    if (isInstAdmin && b.status !== 'ACTIVE' && u.status === 'ACTIVE') {
      if ((await this.otherActiveInstitutionAdmins(s.institutionId, id)) === 0)
        throw this.lastAdminError();
    }
    if (b.status !== 'ACTIVE' && !b.reason)
      throw AppError.validation([{ path: 'reason', code: 'required', message: 'Say why.' }]);
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status: b.status } });
      const signedOut = b.status === 'ACTIVE' ? 0 : await this.signOutAll(tx, id);
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action:
            b.status === 'ACTIVE'
              ? 'user.reactivated'
              : b.status === 'SUSPENDED'
                ? 'user.suspended'
                : 'user.archived',
          entityType: 'user',
          entityId: id,
          before: { status: u.status },
          after: { status: b.status, signedOut },
          reason: b.reason || null,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return { status: b.status, signedOut };
    });
  }

  async signOut(p: Principal, id: string, meta: RequestMeta) {
    const s = adminScope(p);
    const u = await this.visible(s, id);
    this.assertCan(p, 'user.suspend', this.departmentOf(u));
    return this.prisma.$transaction(async (tx) => {
      const signedOut = await this.signOutAll(tx, id, id === p.userId ? p.sessionId : undefined);
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: 'user.signed_out',
          entityType: 'user',
          entityId: id,
          after: { signedOut },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return { signedOut };
    });
  }

  /**
   * Removes the password and signs the person out. They set a new one with "Forgot
   * password" (a code to their email); the administrator never learns it.
   */
  async requirePasswordReset(p: Principal, id: string, meta: RequestMeta) {
    const s = adminScope(p);
    if (id === p.userId) throw AppError.forbidden('Change your own password in Settings.');
    const u = await this.visible(s, id);
    this.assertCan(p, 'user.update', this.departmentOf(u));
    if (u.roleAssignments.some((r) => r.role === 'INSTITUTION_ADMIN') && !s.full)
      throw AppError.forbidden('Only institution administrators can change another administrator.');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash: null } });
      const signedOut = await this.signOutAll(tx, id);
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: 'user.password.reset_required',
          entityType: 'user',
          entityId: id,
          after: { signedOut },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
  }

  /* ───────────── roles ───────────── */

  async assignRole(p: Principal, id: string, b: Out<typeof AssignRoleSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    if (id === p.userId) throw AppError.forbidden('You can’t change your own roles.');
    const u = await this.visible(s, id);
    if (u.status !== 'ACTIVE')
      throw AppError.invalidTransition(u.status.toLowerCase(), 'give a role');
    let scopeType: 'INSTITUTION' | 'DEPARTMENT' = 'INSTITUTION';
    let scopeId = s.institutionId;
    if (b.role === 'INSTITUTION_ADMIN') {
      if (!s.full) throw AppError.forbidden('Only institution administrators can grant that role.');
    } else if (b.role === 'DEPARTMENT_ADMIN') {
      if (!b.departmentId)
        throw AppError.validation([
          { path: 'departmentId', code: 'required', message: 'Pick a department.' },
        ]);
      await this.departmentInScope(s, b.departmentId);
      if (u.studentProfile)
        throw AppError.validation([
          { path: 'role', code: 'invalid', message: 'Students can’t coordinate a department.' },
        ]);
      scopeType = 'DEPARTMENT';
      scopeId = b.departmentId;
    } else if (b.role === 'STUDENT') {
      throw AppError.validation([
        { path: 'role', code: 'invalid', message: 'Create a student account instead.' },
      ]);
    } else if (u.studentProfile) {
      throw AppError.validation([
        { path: 'role', code: 'invalid', message: 'A student account can’t teach.' },
      ]);
    }
    this.assertCan(p, 'role.assign', scopeType === 'DEPARTMENT' ? scopeId : this.departmentOf(u));
    const exists = await this.prisma.roleAssignment.findFirst({
      where: { userId: id, role: b.role, scopeType, scopeId },
    });
    if (exists) return { id: exists.id };
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.roleAssignment.create({
        data: { userId: id, role: b.role, scopeType, scopeId, grantedBy: p.userId },
      });
      if (b.role !== 'STUDENT' && !u.staffProfile)
        await tx.staffProfile.create({
          data: {
            userId: id,
            institutionId: s.institutionId,
            employeeNo: `ID-${id.slice(-6).toUpperCase()}`,
            departmentId: scopeType === 'DEPARTMENT' ? scopeId : null,
          },
        });
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: 'user.role.assigned',
          entityType: 'user',
          entityId: id,
          after: { role: b.role, scopeType, scopeId },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return { id: r.id };
    });
  }

  async removeRole(p: Principal, id: string, assignmentId: string, meta: RequestMeta) {
    const s = adminScope(p);
    if (id === p.userId) throw AppError.forbidden('You can’t change your own roles.');
    await this.visible(s, id);
    const r = await this.prisma.roleAssignment.findFirst({
      where: { id: assignmentId, userId: id },
    });
    if (!r || r.scopeType === 'COURSE') throw AppError.notFound('Role');
    if (r.role === 'INSTITUTION_ADMIN') {
      if (!s.full)
        throw AppError.forbidden('Only institution administrators can remove that role.');
      if ((await this.otherActiveInstitutionAdmins(s.institutionId, id)) === 0)
        throw this.lastAdminError();
    }
    if (r.role === 'STUDENT')
      throw AppError.validation([
        { path: 'role', code: 'invalid', message: 'Archive the student account instead.' },
      ]);
    this.assertCan(p, 'role.assign', r.scopeType === 'DEPARTMENT' ? r.scopeId : null);
    if (r.scopeType === 'DEPARTMENT' && !inScope(s, r.scopeId)) throw AppError.notFound('Role');
    await this.prisma.$transaction(async (tx) => {
      await tx.roleAssignment.delete({ where: { id: r.id } });
      // Roles changed: existing sign-ins keep working, but permissions are read per request.
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: 'user.role.removed',
          entityType: 'user',
          entityId: id,
          before: { role: r.role, scopeType: r.scopeType, scopeId: r.scopeId },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
  }

  /* ───────────── batches ───────────── */

  async transfer(p: Principal, id: string, b: Out<typeof TransferSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    const u = await this.visible(s, id);
    if (!u.studentProfile) throw AppError.notFound('Student');
    const from = u.studentProfile.batch;
    if (from) this.assertCan(p, 'batch.manage', from.program.departmentId);
    const to = await this.batchInScope(s, b.batchId);
    this.assertCan(p, 'batch.manage', to.program.departmentId);
    if (from?.id === to.id)
      throw AppError.validation([
        { path: 'batchId', code: 'same', message: 'The student is already in this class.' },
      ]);
    if (to.capacity) {
      const n = await this.prisma.studentProfile.count({ where: { batchId: to.id } });
      if (n >= to.capacity)
        throw AppError.validation([
          { path: 'batchId', code: 'full', message: `This class is full (${to.capacity}).` },
        ]);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.studentProfile.update({ where: { userId: id }, data: { batchId: to.id } });
      await tx.batchTransfer.create({
        data: {
          studentId: id,
          fromBatchId: from?.id ?? null,
          toBatchId: to.id,
          reason: b.reason,
          byId: p.userId,
        },
      });
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: from ? 'student.transferred' : 'student.batch.assigned',
          entityType: 'user',
          entityId: id,
          before: { batchId: from?.id ?? null },
          after: { batchId: to.id },
          reason: b.reason,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
  }

  /* ───────────── import and export ───────────── */

  async import(
    p: Principal,
    b: Out<typeof ImportSchema>,
    meta: RequestMeta,
  ): Promise<ImportResult> {
    const s = adminScope(p);
    this.assertCan(p, 'user.import', s.departmentIds[0] ?? null);
    const [batches, departments] = await Promise.all([
      this.prisma.batch.findMany({
        where: { archivedAt: null, program: { department: { institutionId: s.institutionId } } },
        include: { program: true },
      }),
      this.prisma.department.findMany({
        where: { institutionId: s.institutionId, archivedAt: null },
      }),
    ]);
    const batchKey = (x: (typeof batches)[number]) =>
      `${x.program.code}/${x.label}/${x.section}`.toUpperCase();
    const errors: ImportResult['errors'] = [];
    const parsed: CreateUser[] = [];
    const seen = {
      username: new Set<string>(),
      email: new Set<string>(),
      number: new Set<string>(),
    };

    b.rows.forEach((row, i) => {
      const n = i + 2; // header is row 1
      const err = (field: string, message: string) => errors.push({ row: n, field, message });
      let batchId: string | null = null;
      let departmentId: string | null = null;
      if (b.kind === 'STUDENT') {
        const key = (row.batch ?? '')
          .trim()
          .toUpperCase()
          .replace(/\s*\/\s*/g, '/');
        if (key) {
          const found = batches.find((x) => batchKey(x) === key);
          if (!found) err('batch', `No active class "${row.batch}". Use PROGRAM/LABEL/SECTION.`);
          else if (!inScope(s, found.program.departmentId))
            err('batch', 'That class is outside your department.');
          else batchId = found.id;
        } else if (!s.full) err('batch', 'Give the class.');
      } else {
        const code = (row.department ?? '').trim().toUpperCase();
        if (code) {
          const d = departments.find((x) => x.code.toUpperCase() === code);
          if (!d) err('department', `No active department "${row.department}".`);
          else if (!inScope(s, d.id)) err('department', 'That department is outside yours.');
          else departmentId = d.id;
        } else if (!s.full) err('department', 'Give the department code.');
      }
      const candidate =
        b.kind === 'STUDENT'
          ? {
              kind: 'STUDENT',
              fullName: row.fullName,
              username: row.username,
              email: row.email,
              phone: row.phone ?? '',
              registrationNo: row.number,
              batchId,
            }
          : {
              kind: 'TEACHER',
              fullName: row.fullName,
              username: row.username,
              email: row.email,
              phone: row.phone ?? '',
              employeeNo: row.number,
              departmentId,
              designation: row.designation ?? '',
            };
      const r = CreateUserSchema.safeParse(candidate);
      if (!r.success) {
        for (const issue of r.error.issues) {
          const f = String(issue.path[0] ?? 'row');
          err(f === 'registrationNo' || f === 'employeeNo' ? 'number' : f, issue.message);
        }
        return;
      }
      const v = r.data;
      const num =
        v.kind === 'STUDENT' ? v.registrationNo : v.kind === 'TEACHER' ? v.employeeNo : '';
      if (seen.username.has(v.username)) err('username', 'Used twice in this file.');
      if (seen.email.has(v.email)) err('email', 'Used twice in this file.');
      if (seen.number.has(num.toUpperCase())) err('number', 'Used twice in this file.');
      seen.username.add(v.username);
      seen.email.add(v.email);
      seen.number.add(num.toUpperCase());
      parsed.push(v);
    });

    // Clashes with existing accounts, in one query per field.
    if (parsed.length) {
      const [users, regs, emps] = await Promise.all([
        this.prisma.user.findMany({
          where: {
            institutionId: s.institutionId,
            OR: [
              { username: { in: parsed.map((x) => x.username), mode: 'insensitive' } },
              { email: { in: parsed.map((x) => x.email), mode: 'insensitive' } },
            ],
          },
          select: { username: true, email: true },
        }),
        this.prisma.studentProfile.findMany({
          where: {
            institutionId: s.institutionId,
            registrationNo: {
              in: parsed.flatMap((x) => (x.kind === 'STUDENT' ? [x.registrationNo] : [])),
            },
          },
          select: { registrationNo: true },
        }),
        this.prisma.staffProfile.findMany({
          where: {
            institutionId: s.institutionId,
            employeeNo: { in: parsed.flatMap((x) => (x.kind !== 'STUDENT' ? [x.employeeNo] : [])) },
          },
          select: { employeeNo: true },
        }),
      ]);
      const takenU = new Set(users.map((u) => u.username.toLowerCase()));
      const takenE = new Set(users.map((u) => u.email.toLowerCase()));
      const takenN = new Set([
        ...regs.map((r) => r.registrationNo),
        ...emps.map((e) => e.employeeNo),
      ]);
      b.rows.forEach((row, i) => {
        const n = i + 2;
        if (takenU.has(row.username.trim().toLowerCase()))
          errors.push({ row: n, field: 'username', message: 'This username is taken.' });
        if (takenE.has(row.email.trim().toLowerCase()))
          errors.push({ row: n, field: 'email', message: 'This email is already used.' });
        if (takenN.has(row.number.trim()))
          errors.push({
            row: n,
            field: 'number',
            message: 'This number already belongs to someone.',
          });
      });
    }
    errors.sort((a, c) => a.row - c.row);
    const badRows = new Set(errors.map((e) => e.row));
    const result: ImportResult = {
      dryRun: b.dryRun,
      total: b.rows.length,
      valid: b.rows.length - badRows.size,
      created: 0,
      errors: errors.slice(0, 500),
    };
    if (b.dryRun || errors.length) return result;

    await this.prisma.$transaction(
      async (tx) => {
        for (const v of parsed) await this.insert(tx, s, v, null);
        await this.audit.record(
          {
            institutionId: s.institutionId,
            actorId: p.userId,
            action: 'user.imported',
            entityType: 'user',
            after: { kind: b.kind, count: parsed.length },
            ip: meta.ip,
            traceId: meta.traceId,
          },
          tx,
        );
      },
      { timeout: 60_000 },
    );
    return { ...result, created: parsed.length };
  }

  async export(
    p: Principal,
    q: Out<typeof UserListQuerySchema>,
    meta: RequestMeta,
  ): Promise<AdminExport> {
    const s = adminScope(p);
    this.assertCan(p, 'user.read', s.departmentIds[0] ?? null);
    const all: AdminUserPage['rows'] = [];
    for (let page = 1; ; page++) {
      const r = await this.list(p, { ...q, page, pageSize: 200 });
      all.push(...r.rows);
      if (all.length >= r.total || !r.rows.length || page > 100) break;
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: all.map((r) => r.id) } },
      select: { id: true, phone: true, createdAt: true },
    });
    const extra = new Map(users.map((u) => [u.id, u]));
    const csv = toCsv(
      [
        'Name',
        'Username',
        'Email',
        'Phone',
        'Type',
        'Number',
        'Department',
        'Program',
        'Class',
        'Semester',
        'Status',
        'Roles',
        'Courses',
        'Last sign-in',
        'Created',
      ],
      all.map((r) => [
        r.fullName,
        r.username,
        r.email,
        extra.get(r.id)?.phone ?? '',
        r.kind,
        r.number ?? '',
        r.department?.code ?? '',
        r.batch?.program ?? '',
        r.batch ? `${r.batch.label} ${r.batch.section}` : '',
        r.batch?.semester ?? '',
        r.status,
        r.roles.join(' '),
        r.courses,
        r.lastLoginAt?.slice(0, 16).replace('T', ' ') ?? '',
        extra.get(r.id) ? dateOnly(extra.get(r.id)!.createdAt) : '',
      ]),
    );
    await this.audit.record({
      institutionId: s.institutionId,
      actorId: p.userId,
      action: 'user.exported',
      entityType: 'user',
      after: { rows: all.length, filter: JSON.parse(JSON.stringify(q)) },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    const kind = (q.kind ?? 'people').toLowerCase();
    return { filename: `ailab-${kind}-${dateOnly(new Date())}.csv`, csv, rows: all.length };
  }
}
