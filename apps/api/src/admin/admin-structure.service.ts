import { Injectable } from '@nestjs/common';
import {
  type AcademicYearSchema,
  type AdminBatch,
  type AdminDepartmentDetail,
  type AdminDepartmentItem,
  type AdminProgram,
  type AdminStructure,
  type BatchSchema,
  type DepartmentSchema,
  ErrorCode,
  type Permission,
  type ProgramSchema,
  type PromoteBatchSchema,
  type SemesterSchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PolicyService } from '../iam/policy.service.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { courseRef } from '../teaching/class-data.js';
import {
  type AdminScope,
  adminScope,
  dateOnly,
  deptRef,
  deptWhere,
  inScope,
  personRef,
  toUserRow,
  userRowInclude,
} from './admin-common.js';

type Out<T extends z.ZodType> = z.output<T>;
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

/**
 * Departments and the academic structure (admin → Departments, Academic structure).
 * The calendar (years, semesters) is institution-wide; programs and classes (batches)
 * belong to a department, so coordinators manage their own.
 */
@Injectable()
export class AdminStructureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly policy: PolicyService,
  ) {}

  private assertCan(p: Principal, perm: Permission, departmentId?: string | null) {
    if (!this.policy.can(p, perm, { departmentId })) throw AppError.forbidden();
  }

  private log(
    s: AdminScope,
    meta: RequestMeta,
    action: string,
    entityType: string,
    entityId: string,
    before?: unknown,
    after?: unknown,
    tx?: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        institutionId: s.institutionId,
        actorId: s.userId,
        action,
        entityType,
        entityId,
        before:
          before === undefined
            ? undefined
            : (JSON.parse(JSON.stringify(before)) as Prisma.InputJsonValue),
        after:
          after === undefined
            ? undefined
            : (JSON.parse(JSON.stringify(after)) as Prisma.InputJsonValue),
        ip: meta.ip,
        traceId: meta.traceId,
      },
      tx,
    );
  }

  private codeTaken(path: string, what: string) {
    return AppError.validation([
      { path, code: 'taken', message: `Another ${what} uses this code.` },
    ]);
  }

  /* ───────────── departments ───────────── */

  private async departmentCounts(ids: string[]) {
    const [programs, students, teachers, courses, coordinators] = await Promise.all([
      this.prisma.program.groupBy({
        by: ['departmentId'],
        where: { departmentId: { in: ids }, archivedAt: null },
        _count: true,
      }),
      this.prisma.studentProfile.findMany({
        where: { batch: { program: { departmentId: { in: ids } } }, user: { status: 'ACTIVE' } },
        select: { batch: { select: { program: { select: { departmentId: true } } } } },
      }),
      this.prisma.staffProfile.groupBy({
        by: ['departmentId'],
        where: {
          departmentId: { in: ids },
          user: { status: 'ACTIVE', roleAssignments: { some: { role: 'TEACHER' } } },
        },
        _count: true,
      }),
      this.prisma.course.groupBy({
        by: ['departmentId'],
        where: { departmentId: { in: ids }, status: { not: 'ARCHIVED' } },
        _count: true,
      }),
      this.prisma.roleAssignment.findMany({
        where: { role: 'DEPARTMENT_ADMIN', scopeType: 'DEPARTMENT', scopeId: { in: ids } },
        include: { user: { select: { id: true, fullName: true, username: true } } },
      }),
    ]);
    return (id: string) => ({
      programs: programs.find((x) => x.departmentId === id)?._count ?? 0,
      students: students.filter((x) => x.batch?.program.departmentId === id).length,
      teachers: teachers.find((x) => x.departmentId === id)?._count ?? 0,
      courses: courses.find((x) => x.departmentId === id)?._count ?? 0,
      coordinators: coordinators.filter((c) => c.scopeId === id).map((c) => personRef(c.user)),
    });
  }

  async departments(p: Principal): Promise<AdminDepartmentItem[]> {
    const s = adminScope(p);
    const rows = await this.prisma.department.findMany({
      where: { institutionId: s.institutionId, ...(s.full ? {} : { id: { in: s.departmentIds } }) },
      orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { code: 'asc' }],
    });
    const counts = await this.departmentCounts(rows.map((r) => r.id));
    return rows.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description,
      active: !d.archivedAt,
      ...counts(d.id),
    }));
  }

  private async visibleDepartment(s: AdminScope, id: string) {
    const d = await this.prisma.department.findFirst({
      where: { id, institutionId: s.institutionId },
    });
    if (!d || !inScope(s, d.id)) throw AppError.notFound('Department');
    return d;
  }

  async department(p: Principal, id: string): Promise<AdminDepartmentDetail> {
    const s = adminScope(p);
    const d = await this.visibleDepartment(s, id);
    const [
      counts,
      structure,
      teachers,
      students,
      courses,
      batches,
      marks,
      verifiedLab,
      submissions,
    ] = await Promise.all([
      this.departmentCounts([id]),
      this.programsOf(s, [id]),
      this.prisma.user.findMany({
        where: {
          staffProfile: { departmentId: id },
          roleAssignments: { some: { role: 'TEACHER' } },
        },
        include: userRowInclude,
        orderBy: { fullName: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { studentProfile: { batch: { program: { departmentId: id } } } },
        include: userRowInclude,
        orderBy: { fullName: 'asc' },
        take: 500,
      }),
      this.prisma.course.findMany({
        where: { departmentId: id },
        include: {
          department: true,
          semester: { include: { academicYear: true } },
          staff: { include: { user: { select: { id: true, fullName: true, username: true } } } },
          _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
        },
        orderBy: [{ status: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.batch.count({ where: { program: { departmentId: id }, archivedAt: null } }),
      this.prisma.attendanceMark.groupBy({
        by: ['status'],
        where: { session: { course: { departmentId: id, status: 'PUBLISHED' } } },
        _count: true,
      }),
      this.prisma.labSubmission.count({
        where: { status: 'VERIFIED', experiment: { activity: { course: { departmentId: id } } } },
      }),
      this.prisma.submission.count({
        where: {
          status: { not: 'DRAFT' },
          assignment: { activity: { course: { departmentId: id } } },
        },
      }),
    ]);
    const totalMarks = marks.reduce((a, m) => a + m._count, 0);
    const absent = marks.find((m) => m.status === 'ABSENT')?._count ?? 0;
    return {
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description,
      email: d.email,
      phone: d.phone,
      active: !d.archivedAt,
      ...counts(id),
      stats: {
        batches,
        activeCourses: courses.filter((c) => c.status === 'PUBLISHED').length,
        attendancePct: totalMarks ? Math.round(((totalMarks - absent) / totalMarks) * 100) : null,
        verifiedLab,
        submissions,
      },
      programList: structure,
      teachersList: teachers.map(toUserRow),
      studentsList: students.map(toUserRow),
      coursesList: courses.map((c) => ({
        ...courseRef(c),
        status: c.status,
        department: deptRef(c.department),
        semester: `${c.semester.label} · ${c.semester.academicYear.label}`,
        semesterId: c.semesterId,
        teachers: c.staff.filter((x) => x.role === 'TEACHER').map((x) => personRef(x.user)),
        assistants: c.staff.filter((x) => x.role === 'ASSISTANT').map((x) => personRef(x.user)),
        students: c._count.enrolments,
      })),
      canEdit: this.policy.can(p, 'department.manage', { departmentId: id }),
      canManageCoordinators: this.policy.can(p, 'role.assign', { departmentId: id }),
    };
  }

  async createDepartment(p: Principal, b: Out<typeof DepartmentSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    this.assertCan(p, 'institution.manage');
    if (
      await this.prisma.department.count({
        where: { institutionId: s.institutionId, code: b.code },
      })
    )
      throw this.codeTaken('code', 'department');
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.department.create({ data: { institutionId: s.institutionId, ...b } });
      await this.log(s, meta, 'department.created', 'department', d.id, undefined, b, tx);
      return { id: d.id };
    });
  }

  async updateDepartment(
    p: Principal,
    id: string,
    b: Out<typeof DepartmentSchema>,
    meta: RequestMeta,
  ) {
    const s = adminScope(p);
    const d = await this.visibleDepartment(s, id);
    this.assertCan(p, 'department.manage', id);
    if (b.code !== d.code) {
      // A department's code appears on courses and exports: only institution admins change it.
      this.assertCan(p, 'institution.manage');
      if (
        await this.prisma.department.count({
          where: { institutionId: s.institutionId, code: b.code, id: { not: id } },
        })
      )
        throw this.codeTaken('code', 'department');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.department.update({ where: { id }, data: b });
      await this.log(
        s,
        meta,
        'department.updated',
        'department',
        id,
        { name: d.name, code: d.code, description: d.description, email: d.email, phone: d.phone },
        b,
        tx,
      );
    });
  }

  async setDepartmentActive(p: Principal, id: string, active: boolean, meta: RequestMeta) {
    const s = adminScope(p);
    const d = await this.visibleDepartment(s, id);
    this.assertCan(p, 'institution.manage');
    if (!d.archivedAt === active) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.department.update({
        where: { id },
        data: { archivedAt: active ? null : new Date() },
      });
      await this.log(
        s,
        meta,
        active ? 'department.activated' : 'department.deactivated',
        'department',
        id,
        { active: !active },
        { active },
        tx,
      );
    });
  }

  async addCoordinator(p: Principal, id: string, userId: string, meta: RequestMeta) {
    const s = adminScope(p);
    await this.visibleDepartment(s, id);
    this.assertCan(p, 'role.assign', id);
    if (userId === p.userId) throw AppError.forbidden('You can’t change your own roles.');
    const u = await this.prisma.user.findFirst({
      where: { id: userId, institutionId: s.institutionId, status: 'ACTIVE', studentProfile: null },
      include: { roleAssignments: true, staffProfile: true },
    });
    if (
      !u ||
      !u.roleAssignments.some(
        (r) =>
          r.role === 'TEACHER' || r.role === 'DEPARTMENT_ADMIN' || r.role === 'INSTITUTION_ADMIN',
      )
    )
      throw AppError.validation([
        { path: 'userId', code: 'invalid', message: 'Pick an active staff member.' },
      ]);
    if (!s.full && u.staffProfile?.departmentId && !inScope(s, u.staffProfile.departmentId))
      throw AppError.validation([
        { path: 'userId', code: 'invalid', message: 'Pick someone from this department.' },
      ]);
    const exists = u.roleAssignments.find((r) => r.role === 'DEPARTMENT_ADMIN' && r.scopeId === id);
    if (exists) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.roleAssignment.create({
        data: {
          userId,
          role: 'DEPARTMENT_ADMIN',
          scopeType: 'DEPARTMENT',
          scopeId: id,
          grantedBy: p.userId,
        },
      });
      await this.log(
        s,
        meta,
        'user.role.assigned',
        'user',
        userId,
        undefined,
        { role: 'DEPARTMENT_ADMIN', scopeType: 'DEPARTMENT', scopeId: id },
        tx,
      );
    });
  }

  async removeCoordinator(p: Principal, id: string, userId: string, meta: RequestMeta) {
    const s = adminScope(p);
    await this.visibleDepartment(s, id);
    this.assertCan(p, 'role.assign', id);
    if (userId === p.userId) throw AppError.forbidden('You can’t change your own roles.');
    const r = await this.prisma.roleAssignment.findFirst({
      where: { userId, role: 'DEPARTMENT_ADMIN', scopeType: 'DEPARTMENT', scopeId: id },
    });
    if (!r) throw AppError.notFound('Coordinator');
    await this.prisma.$transaction(async (tx) => {
      await tx.roleAssignment.delete({ where: { id: r.id } });
      await this.log(
        s,
        meta,
        'user.role.removed',
        'user',
        userId,
        { role: 'DEPARTMENT_ADMIN', scopeType: 'DEPARTMENT', scopeId: id },
        undefined,
        tx,
      );
    });
  }

  /* ───────────── structure overview ───────────── */

  private async programsOf(s: AdminScope, onlyDepartments?: string[]): Promise<AdminProgram[]> {
    const rows = await this.prisma.program.findMany({
      where: {
        department: { institutionId: s.institutionId },
        ...(onlyDepartments ? { departmentId: { in: onlyDepartments } } : deptWhere(s)),
      },
      include: {
        department: true,
        batches: {
          where: { archivedAt: null },
          select: { _count: { select: { students: true } } },
        },
      },
      orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { code: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      departmentId: r.departmentId,
      department: r.department.code,
      name: r.name,
      code: r.code,
      level: r.level,
      durationSemesters: r.durationSemesters,
      totalCredits: r.totalCredits,
      description: r.description,
      active: !r.archivedAt,
      batches: r.batches.length,
      students: r.batches.reduce((a, b) => a + b._count.students, 0),
    }));
  }

  async structure(p: Principal): Promise<AdminStructure> {
    const s = adminScope(p);
    const [years, programs, batches, departments, courseCounts] = await Promise.all([
      this.prisma.academicYear.findMany({
        where: { institutionId: s.institutionId },
        include: { semesters: { orderBy: { number: 'asc' } } },
        orderBy: { startsOn: 'desc' },
      }),
      this.programsOf(s),
      this.prisma.batch.findMany({
        where: { program: { department: { institutionId: s.institutionId }, ...deptWhere(s) } },
        include: {
          program: true,
          advisor: { select: { id: true, fullName: true, username: true } },
          _count: { select: { students: true } },
        },
        orderBy: [
          { archivedAt: { sort: 'asc', nulls: 'first' } },
          { label: 'desc' },
          { section: 'asc' },
        ],
      }),
      this.prisma.department.findMany({
        where: {
          institutionId: s.institutionId,
          archivedAt: null,
          ...(s.full ? {} : { id: { in: s.departmentIds } }),
        },
        orderBy: { code: 'asc' },
      }),
      this.prisma.course.groupBy({
        by: ['semesterId'],
        where: { institutionId: s.institutionId },
        _count: true,
      }),
    ]);
    return {
      years: years.map((y) => ({
        id: y.id,
        label: y.label,
        startsOn: dateOnly(y.startsOn),
        endsOn: dateOnly(y.endsOn),
        status: y.status,
        semesters: y.semesters.map((m) => ({
          id: m.id,
          number: m.number,
          label: m.label,
          startsOn: dateOnly(m.startsOn),
          endsOn: dateOnly(m.endsOn),
          status: m.status,
          courses: courseCounts.find((c) => c.semesterId === m.id)?._count ?? 0,
        })),
      })),
      programs,
      batches: batches.map((b) => this.toBatch(b)),
      departments: departments.map(deptRef),
      canEditCalendar: this.policy.can(p, 'institution.manage'),
    };
  }

  private toBatch(
    b: Prisma.BatchGetPayload<{
      include: {
        program: true;
        advisor: { select: { id: true; fullName: true; username: true } };
        _count: { select: { students: true } };
      };
    }>,
  ): AdminBatch {
    return {
      id: b.id,
      programId: b.programId,
      program: b.program.name,
      programCode: b.program.code,
      departmentId: b.program.departmentId,
      label: b.label,
      section: b.section,
      currentSemester: b.currentSemester,
      durationSemesters: b.program.durationSemesters,
      admissionYear: b.admissionYear,
      capacity: b.capacity,
      advisor: b.advisor ? personRef(b.advisor) : null,
      students: b._count.students,
      active: !b.archivedAt,
    };
  }

  /* ───────────── calendar: years and semesters ───────────── */

  private async yearOf(s: AdminScope, id: string) {
    const y = await this.prisma.academicYear.findFirst({
      where: { id, institutionId: s.institutionId },
    });
    if (!y) throw AppError.notFound('Academic year');
    return y;
  }

  async saveYear(
    p: Principal,
    id: string | null,
    b: Out<typeof AcademicYearSchema>,
    meta: RequestMeta,
  ) {
    const s = adminScope(p);
    this.assertCan(p, 'institution.manage');
    const before = id ? await this.yearOf(s, id) : null;
    if (before?.status === 'ARCHIVED')
      throw AppError.invalidTransition('archived', 'edit this year');
    const clash = await this.prisma.academicYear.count({
      where: { institutionId: s.institutionId, label: b.label, ...(id ? { id: { not: id } } : {}) },
    });
    if (clash)
      throw AppError.validation([
        { path: 'label', code: 'taken', message: 'Another year has this label.' },
      ]);
    if (b.status === 'ARCHIVED')
      throw AppError.validation([
        { path: 'status', code: 'invalid', message: 'Use “Archive” to archive a year.' },
      ]);
    if (before) {
      const outside = await this.prisma.semester.count({
        where: {
          academicYearId: before.id,
          OR: [{ startsOn: { lt: day(b.startsOn) } }, { endsOn: { gt: day(b.endsOn) } }],
        },
      });
      if (outside)
        throw AppError.validation([
          { path: 'startsOn', code: 'range', message: 'Some semesters fall outside these dates.' },
        ]);
    }
    return this.prisma.$transaction(async (tx) => {
      const data = {
        label: b.label,
        status: b.status,
        startsOn: day(b.startsOn),
        endsOn: day(b.endsOn),
      };
      const y = id
        ? await tx.academicYear.update({ where: { id }, data })
        : await tx.academicYear.create({ data: { institutionId: s.institutionId, ...data } });
      await this.log(
        s,
        meta,
        id ? 'academic_year.updated' : 'academic_year.created',
        'academic_year',
        y.id,
        before
          ? {
              label: before.label,
              status: before.status,
              startsOn: dateOnly(before.startsOn),
              endsOn: dateOnly(before.endsOn),
            }
          : undefined,
        b,
        tx,
      );
      return { id: y.id };
    });
  }

  async saveSemester(
    p: Principal,
    id: string | null,
    b: Out<typeof SemesterSchema>,
    meta: RequestMeta,
  ) {
    const s = adminScope(p);
    this.assertCan(p, 'institution.manage');
    const y = await this.yearOf(s, b.academicYearId);
    if (y.status === 'ARCHIVED') throw AppError.invalidTransition('archived', 'change this year');
    const before = id
      ? await this.prisma.semester.findFirst({
          where: { id, academicYear: { institutionId: s.institutionId } },
        })
      : null;
    if (id && !before) throw AppError.notFound('Semester');
    if (before?.status === 'ARCHIVED')
      throw AppError.invalidTransition('archived', 'edit this semester');
    if (b.status === 'ARCHIVED')
      throw AppError.validation([
        { path: 'status', code: 'invalid', message: 'Use “Archive” to archive a semester.' },
      ]);
    const errors = [];
    if (day(b.startsOn) < y.startsOn || day(b.endsOn) > y.endsOn)
      errors.push({
        path: 'startsOn',
        code: 'range',
        message: `Keep the dates inside ${y.label} (${dateOnly(y.startsOn)} – ${dateOnly(y.endsOn)}).`,
      });
    const clash = await this.prisma.semester.count({
      where: { academicYearId: y.id, number: b.number, ...(id ? { id: { not: id } } : {}) },
    });
    if (clash)
      errors.push({
        path: 'number',
        code: 'taken',
        message: 'This year already has that semester number.',
      });
    const overlap = await this.prisma.semester.count({
      where: {
        academicYearId: y.id,
        ...(id ? { id: { not: id } } : {}),
        startsOn: { lte: day(b.endsOn) },
        endsOn: { gte: day(b.startsOn) },
      },
    });
    if (overlap)
      errors.push({
        path: 'endsOn',
        code: 'overlap',
        message: 'These dates overlap another semester.',
      });
    if (errors.length) throw AppError.validation(errors);
    return this.prisma.$transaction(async (tx) => {
      const data = {
        academicYearId: y.id,
        number: b.number,
        label: b.label,
        status: b.status,
        startsOn: day(b.startsOn),
        endsOn: day(b.endsOn),
      };
      const m = id
        ? await tx.semester.update({ where: { id }, data })
        : await tx.semester.create({ data });
      await this.log(
        s,
        meta,
        id ? 'semester.updated' : 'semester.created',
        'semester',
        m.id,
        before
          ? {
              label: before.label,
              status: before.status,
              startsOn: dateOnly(before.startsOn),
              endsOn: dateOnly(before.endsOn),
            }
          : undefined,
        b,
        tx,
      );
      return { id: m.id };
    });
  }

  /**
   * Archives a finished period: its courses are archived and their active enrolments
   * marked completed. Students keep read access to their records (docs/permissions.md).
   */
  async archivePeriod(p: Principal, kind: 'year' | 'semester', id: string, meta: RequestMeta) {
    const s = adminScope(p);
    this.assertCan(p, 'institution.manage');
    const semesters =
      kind === 'year'
        ? (await this.yearOf(s, id),
          await this.prisma.semester.findMany({ where: { academicYearId: id } }))
        : await this.prisma.semester.findMany({
            where: { id, academicYear: { institutionId: s.institutionId } },
          });
    if (kind === 'semester' && !semesters.length) throw AppError.notFound('Semester');
    const period =
      kind === 'year'
        ? await this.prisma.academicYear.findUniqueOrThrow({ where: { id } })
        : semesters[0]!;
    if (period.status === 'ARCHIVED') return { courses: 0, enrolments: 0 };
    if (period.status !== 'CLOSED')
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        `Close the ${kind} first, then archive it.`,
      );
    if (kind === 'year' && semesters.some((m) => m.status === 'ACTIVE' || m.status === 'PLANNED'))
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'Close every semester of this year first.',
      );
    const ids = semesters.map((m) => m.id);
    return this.prisma.$transaction(async (tx) => {
      const enrol = await tx.courseEnrolment.updateMany({
        where: { status: 'ACTIVE', course: { semesterId: { in: ids } } },
        data: { status: 'COMPLETED' },
      });
      const courses = await tx.course.updateMany({
        where: { semesterId: { in: ids }, status: { not: 'ARCHIVED' } },
        data: { status: 'ARCHIVED' },
      });
      await tx.semester.updateMany({ where: { id: { in: ids } }, data: { status: 'ARCHIVED' } });
      if (kind === 'year')
        await tx.academicYear.update({ where: { id }, data: { status: 'ARCHIVED' } });
      const result = { courses: courses.count, enrolments: enrol.count };
      await this.log(
        s,
        meta,
        `${kind === 'year' ? 'academic_year' : 'semester'}.archived`,
        kind === 'year' ? 'academic_year' : 'semester',
        id,
        { status: 'CLOSED' },
        { status: 'ARCHIVED', ...result },
        tx,
      );
      return result;
    });
  }

  /* ───────────── programs ───────────── */

  async saveProgram(
    p: Principal,
    id: string | null,
    b: Out<typeof ProgramSchema>,
    meta: RequestMeta,
  ) {
    const s = adminScope(p);
    const before = id
      ? await this.prisma.program.findFirst({
          where: { id, department: { institutionId: s.institutionId } },
        })
      : null;
    if (id && (!before || !inScope(s, before.departmentId))) throw AppError.notFound('Program');
    const dept = await this.prisma.department.findFirst({
      where: { id: b.departmentId, institutionId: s.institutionId, archivedAt: null },
    });
    if (!dept || !inScope(s, dept.id))
      throw AppError.validation([
        { path: 'departmentId', code: 'invalid', message: 'Pick an active department.' },
      ]);
    this.assertCan(p, 'department.manage', dept.id);
    if (before) this.assertCan(p, 'department.manage', before.departmentId);
    if (
      await this.prisma.program.count({
        where: { departmentId: dept.id, code: b.code, ...(id ? { id: { not: id } } : {}) },
      })
    )
      throw this.codeTaken('code', 'program in this department');
    if (before && b.durationSemesters < before.durationSemesters) {
      const beyond = await this.prisma.batch.count({
        where: {
          programId: before.id,
          archivedAt: null,
          currentSemester: { gt: b.durationSemesters },
        },
      });
      if (beyond)
        throw AppError.validation([
          {
            path: 'durationSemesters',
            code: 'range',
            message: 'A class is already past that semester.',
          },
        ]);
    }
    return this.prisma.$transaction(async (tx) => {
      const r = id
        ? await tx.program.update({ where: { id }, data: b })
        : await tx.program.create({ data: b });
      await this.log(
        s,
        meta,
        id ? 'program.updated' : 'program.created',
        'program',
        r.id,
        before
          ? {
              name: before.name,
              code: before.code,
              level: before.level,
              durationSemesters: before.durationSemesters,
              departmentId: before.departmentId,
            }
          : undefined,
        b,
        tx,
      );
      return { id: r.id };
    });
  }

  async setProgramActive(p: Principal, id: string, active: boolean, meta: RequestMeta) {
    const s = adminScope(p);
    const r = await this.prisma.program.findFirst({
      where: { id, department: { institutionId: s.institutionId } },
    });
    if (!r || !inScope(s, r.departmentId)) throw AppError.notFound('Program');
    this.assertCan(p, 'department.manage', r.departmentId);
    if (!active && (await this.prisma.batch.count({ where: { programId: id, archivedAt: null } })))
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'Archive or graduate its classes first.',
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.program.update({ where: { id }, data: { archivedAt: active ? null : new Date() } });
      await this.log(
        s,
        meta,
        active ? 'program.restored' : 'program.archived',
        'program',
        id,
        undefined,
        { active },
        tx,
      );
    });
  }

  /* ───────────── classes (batches) ───────────── */

  private async batchOf(s: AdminScope, id: string) {
    const b = await this.prisma.batch.findFirst({
      where: { id, program: { department: { institutionId: s.institutionId } } },
      include: { program: true },
    });
    if (!b || !inScope(s, b.program.departmentId)) throw AppError.notFound('Class');
    return b;
  }

  async saveBatch(p: Principal, id: string | null, b: Out<typeof BatchSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    const before = id ? await this.batchOf(s, id) : null;
    const program = await this.prisma.program.findFirst({
      where: { id: b.programId, archivedAt: null, department: { institutionId: s.institutionId } },
    });
    if (!program || !inScope(s, program.departmentId))
      throw AppError.validation([
        { path: 'programId', code: 'invalid', message: 'Pick an active program.' },
      ]);
    this.assertCan(p, 'batch.manage', program.departmentId);
    if (before) this.assertCan(p, 'batch.manage', before.program.departmentId);
    const errors = [];
    if (b.currentSemester > program.durationSemesters)
      errors.push({
        path: 'currentSemester',
        code: 'range',
        message: `${program.code} runs for ${program.durationSemesters} semesters.`,
      });
    if (
      await this.prisma.batch.count({
        where: {
          programId: program.id,
          label: b.label,
          section: b.section,
          ...(id ? { id: { not: id } } : {}),
        },
      })
    )
      errors.push({
        path: 'section',
        code: 'taken',
        message: 'This program already has that class and section.',
      });
    if (b.advisorId) {
      const ok = await this.prisma.user.count({
        where: {
          id: b.advisorId,
          institutionId: s.institutionId,
          status: 'ACTIVE',
          roleAssignments: { some: { role: 'TEACHER' } },
        },
      });
      if (!ok)
        errors.push({ path: 'advisorId', code: 'invalid', message: 'Pick an active teacher.' });
    }
    if (id && b.capacity) {
      const n = await this.prisma.studentProfile.count({ where: { batchId: id } });
      if (n > b.capacity)
        errors.push({
          path: 'capacity',
          code: 'range',
          message: `The class already has ${n} students.`,
        });
    }
    if (errors.length) throw AppError.validation(errors);
    return this.prisma.$transaction(async (tx) => {
      const r = id
        ? await tx.batch.update({ where: { id }, data: b })
        : await tx.batch.create({ data: b });
      await this.log(
        s,
        meta,
        id ? 'batch.updated' : 'batch.created',
        'batch',
        r.id,
        before
          ? {
              programId: before.programId,
              label: before.label,
              section: before.section,
              currentSemester: before.currentSemester,
              advisorId: before.advisorId,
              capacity: before.capacity,
            }
          : undefined,
        b,
        tx,
      );
      return { id: r.id };
    });
  }

  /**
   * Moves a class to its next semester. After the last semester, `graduate` archives the
   * class, archives its students' accounts and completes their enrolments.
   */
  async promoteBatch(
    p: Principal,
    id: string,
    b: Out<typeof PromoteBatchSchema>,
    meta: RequestMeta,
  ) {
    const s = adminScope(p);
    const batch = await this.batchOf(s, id);
    this.assertCan(p, 'batch.manage', batch.program.departmentId);
    if (batch.archivedAt) throw AppError.invalidTransition('archived', 'promote this class');
    const last = batch.currentSemester >= batch.program.durationSemesters;
    if (!last) {
      await this.prisma.$transaction(async (tx) => {
        await tx.batch.update({
          where: { id },
          data: { currentSemester: batch.currentSemester + 1 },
        });
        await this.log(
          s,
          meta,
          'batch.promoted',
          'batch',
          id,
          { currentSemester: batch.currentSemester },
          { currentSemester: batch.currentSemester + 1 },
          tx,
        );
      });
      return { currentSemester: batch.currentSemester + 1, graduated: 0 };
    }
    if (!b.graduate)
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'This class finished its last semester. Graduate it instead.',
      );
    return this.prisma.$transaction(async (tx) => {
      const students = await tx.studentProfile.findMany({
        where: { batchId: id },
        select: { userId: true },
      });
      const ids = students.map((x) => x.userId);
      await tx.courseEnrolment.updateMany({
        where: { userId: { in: ids }, status: 'ACTIVE' },
        data: { status: 'COMPLETED' },
      });
      const archived = await tx.user.updateMany({
        where: { id: { in: ids }, status: 'ACTIVE' },
        data: { status: 'ARCHIVED' },
      });
      await tx.userSession.updateMany({
        where: { userId: { in: ids }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.batch.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.log(
        s,
        meta,
        'batch.graduated',
        'batch',
        id,
        undefined,
        { students: ids.length, archived: archived.count },
        tx,
      );
      return { currentSemester: batch.currentSemester, graduated: archived.count };
    });
  }

  async setBatchActive(p: Principal, id: string, active: boolean, meta: RequestMeta) {
    const s = adminScope(p);
    const b = await this.batchOf(s, id);
    this.assertCan(p, 'batch.manage', b.program.departmentId);
    if (active && b.program.archivedAt)
      throw AppError.invalidTransition('in an archived program', 'restore this class');
    await this.prisma.$transaction(async (tx) => {
      await tx.batch.update({ where: { id }, data: { archivedAt: active ? null : new Date() } });
      await this.log(
        s,
        meta,
        active ? 'batch.restored' : 'batch.archived',
        'batch',
        id,
        undefined,
        { active },
        tx,
      );
    });
  }
}
