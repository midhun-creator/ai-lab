import { Injectable } from '@nestjs/common';
import {
  type AdminCourseDetail,
  type AdminCourseRow,
  type AdminEnrolSchema,
  type CourseStaffSchema,
  ErrorCode,
  type Permission,
  type ReassignSchema,
  type TeacherWorkloadRow,
} from '@ailab/contracts';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PolicyService } from '../iam/policy.service.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { courseRef } from '../teaching/class-data.js';
import {
  type AdminScope,
  adminScope,
  deptRef,
  deptWhere,
  inScope,
  personRef,
} from './admin-common.js';

type Out<T extends z.ZodType> = z.output<T>;

export const AdminCourseSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'Enter the course code.')
    .max(20)
    .regex(/^[A-Z0-9-]+$/, 'Letters, digits and dashes only.'),
  title: z.string().trim().min(2, 'Enter the course title.').max(160),
  description: z.string().trim().max(2000).default(''),
  departmentId: z.uuid(),
  semesterId: z.uuid(),
  credits: z.number().int().min(0).max(30).nullable().default(null),
  assessment: z.enum(['THEORY', 'PRACTICAL']).optional(),
  teacherId: z.uuid().nullable().default(null),
});
export const CourseStatusSchema = z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']) });
export const EnrolmentStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'WITHDRAWN', 'COMPLETED']),
});

const courseInclude = {
  department: true,
  semester: { include: { academicYear: true } },
  staff: { include: { user: { select: { id: true, fullName: true, username: true } } } },
  _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
} satisfies Prisma.CourseInclude;

/**
 * Courses as administration sees them (admin → Courses and teaching): who teaches what,
 * who is enrolled and each teacher's load. Admins assign people; they never touch
 * content, grades or verification, which stay with course staff.
 */
@Injectable()
export class AdminCoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly policy: PolicyService,
    private readonly settings: SettingsService,
  ) {}

  private assertCan(p: Principal, perm: Permission, departmentId: string) {
    if (!this.policy.can(p, perm, { departmentId })) throw AppError.forbidden();
  }

  private log(
    s: AdminScope,
    meta: RequestMeta,
    action: string,
    entityId: string,
    before?: object,
    after?: object,
    tx?: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      {
        institutionId: s.institutionId,
        actorId: s.userId,
        action,
        entityType: 'course',
        entityId,
        before: before as Prisma.InputJsonValue | undefined,
        after: after as Prisma.InputJsonValue | undefined,
        ip: meta.ip,
        traceId: meta.traceId,
      },
      tx,
    );
  }

  private toRow(c: Prisma.CourseGetPayload<{ include: typeof courseInclude }>): AdminCourseRow {
    return {
      ...courseRef(c),
      status: c.status,
      department: deptRef(c.department),
      semester: `${c.semester.label} · ${c.semester.academicYear.label}`,
      semesterId: c.semesterId,
      teachers: c.staff.filter((x) => x.role === 'TEACHER').map((x) => personRef(x.user)),
      assistants: c.staff.filter((x) => x.role === 'ASSISTANT').map((x) => personRef(x.user)),
      students: c._count.enrolments,
    };
  }

  private async courseOf(s: AdminScope, id: string) {
    const c = await this.prisma.course.findFirst({
      where: { id, institutionId: s.institutionId },
      include: courseInclude,
    });
    if (!c || !inScope(s, c.departmentId)) throw AppError.notFound('Course');
    return c;
  }

  private async activeTeacher(s: AdminScope, userId: string, path = 'userId') {
    const u = await this.prisma.user.findFirst({
      where: {
        id: userId,
        institutionId: s.institutionId,
        status: 'ACTIVE',
        roleAssignments: { some: { role: 'TEACHER' } },
      },
      select: { id: true, fullName: true },
    });
    if (!u)
      throw AppError.validation([{ path, code: 'invalid', message: 'Pick an active teacher.' }]);
    return u;
  }

  async list(
    p: Principal,
    q: {
      semesterId?: string;
      departmentId?: string;
      status?: string;
      q?: string;
      unstaffed?: string;
    },
  ) {
    const s = adminScope(p);
    const rows = await this.prisma.course.findMany({
      where: {
        institutionId: s.institutionId,
        ...deptWhere(s),
        ...(q.semesterId ? { semesterId: q.semesterId } : {}),
        ...(q.departmentId ? { departmentId: q.departmentId } : {}),
        ...(q.unstaffed ? { staff: { none: { role: 'TEACHER' } } } : {}),
        ...(q.status === 'DRAFT' || q.status === 'PUBLISHED' || q.status === 'ARCHIVED'
          ? { status: q.status }
          : {}),
        ...(q.q
          ? {
              OR: [
                { code: { contains: q.q, mode: 'insensitive' } },
                { title: { contains: q.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: courseInclude,
      orderBy: [{ semester: { startsOn: 'desc' } }, { code: 'asc' }],
      take: 500,
    });
    return rows.map((c) => this.toRow(c));
  }

  async detail(p: Principal, id: string): Promise<AdminCourseDetail> {
    const s = adminScope(p);
    const c = await this.courseOf(s, id);
    const [enrolments, batches] = await Promise.all([
      this.prisma.courseEnrolment.findMany({
        where: { courseId: id },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              username: true,
              studentProfile: {
                select: { registrationNo: true, batch: { select: { label: true, section: true } } },
              },
            },
          },
        },
        orderBy: { user: { fullName: 'asc' } },
      }),
      this.prisma.batch.findMany({
        where: { archivedAt: null, program: { departmentId: c.departmentId } },
        include: { program: true },
        orderBy: [{ label: 'desc' }, { section: 'asc' }],
      }),
    ]);
    return {
      ...this.toRow(c),
      enrolments: enrolments.map((e) => ({
        student: {
          ...personRef(e.user),
          registrationNo: e.user.studentProfile?.registrationNo ?? null,
          batch: e.user.studentProfile?.batch
            ? `${e.user.studentProfile.batch.label} ${e.user.studentProfile.batch.section}`
            : null,
        },
        status: e.status,
        enrolledAt: e.enrolledAt.toISOString(),
      })),
      batches: batches.map((b) => ({
        id: b.id,
        label: `${b.program.code} ${b.label} ${b.section} · Sem ${b.currentSemester}`,
      })),
      canManage:
        this.policy.can(p, 'course.archive', { departmentId: c.departmentId }) &&
        this.policy.can(p, 'course.staff.manage', { departmentId: c.departmentId }),
      canEnrol: this.policy.can(p, 'course.enrolment.manage', { departmentId: c.departmentId }),
    };
  }

  async create(p: Principal, b: Out<typeof AdminCourseSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    const [dept, sem] = await Promise.all([
      this.prisma.department.findFirst({
        where: { id: b.departmentId, institutionId: s.institutionId, archivedAt: null },
      }),
      this.prisma.semester.findFirst({
        where: {
          id: b.semesterId,
          academicYear: { institutionId: s.institutionId },
          status: { in: ['PLANNED', 'ACTIVE'] },
        },
      }),
    ]);
    const errors = [];
    if (!dept || !inScope(s, dept.id))
      errors.push({ path: 'departmentId', code: 'invalid', message: 'Pick an active department.' });
    if (!sem)
      errors.push({
        path: 'semesterId',
        code: 'invalid',
        message: 'Pick a planned or active semester.',
      });
    if (errors.length) throw AppError.validation(errors);
    this.assertCan(p, 'course.create', dept!.id);
    if (await this.prisma.course.count({ where: { semesterId: sem!.id, code: b.code } }))
      throw AppError.validation([
        {
          path: 'code',
          code: 'taken',
          message: 'This semester already has a course with this code.',
        },
      ]);
    if (b.teacherId) await this.activeTeacher(s, b.teacherId, 'teacherId');
    const defaults = (await this.settings.get(s.institutionId)).defaults;
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.course.create({
        data: {
          institutionId: s.institutionId,
          departmentId: dept!.id,
          semesterId: sem!.id,
          code: b.code,
          title: b.title,
          description: b.description,
          credits: b.credits,
          assessment: b.assessment ?? defaults.assessment,
          tint: defaults.courseTint,
          status: 'DRAFT',
        },
      });
      if (b.teacherId)
        await tx.courseStaff.create({
          data: { courseId: c.id, userId: b.teacherId, role: 'TEACHER' },
        });
      await this.log(s, meta, 'course.created', c.id, undefined, { ...b }, tx);
      return { id: c.id };
    });
  }

  async setStatus(
    p: Principal,
    id: string,
    status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED',
    meta: RequestMeta,
  ) {
    const s = adminScope(p);
    const c = await this.courseOf(s, id);
    this.assertCan(p, 'course.archive', c.departmentId);
    if (c.status === status) return;
    if (status === 'PUBLISHED' && !c.staff.some((x) => x.role === 'TEACHER'))
      throw new AppError(ErrorCode.INVALID_STATE_TRANSITION, 'Assign a teacher before publishing.');
    await this.prisma.$transaction(async (tx) => {
      await tx.course.update({ where: { id }, data: { status } });
      await this.log(
        s,
        meta,
        status === 'ARCHIVED'
          ? 'course.archived'
          : status === 'PUBLISHED'
            ? 'course.published'
            : 'course.unpublished',
        id,
        { status: c.status },
        { status },
        tx,
      );
    });
  }

  async addStaff(p: Principal, id: string, b: Out<typeof CourseStaffSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    const c = await this.courseOf(s, id);
    this.assertCan(p, 'course.staff.manage', c.departmentId);
    if (c.status === 'ARCHIVED') throw AppError.invalidTransition('archived', 'change staff');
    await this.activeTeacher(s, b.userId);
    const before = c.staff.find((x) => x.userId === b.userId);
    if (before?.role === b.role) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.courseStaff.upsert({
        where: { courseId_userId: { courseId: id, userId: b.userId } },
        create: { courseId: id, userId: b.userId, role: b.role },
        update: { role: b.role },
      });
      await this.log(
        s,
        meta,
        'course.staff.assigned',
        id,
        before ? { userId: b.userId, role: before.role } : undefined,
        { ...b },
        tx,
      );
    });
  }

  async removeStaff(p: Principal, id: string, userId: string, meta: RequestMeta) {
    const s = adminScope(p);
    const c = await this.courseOf(s, id);
    this.assertCan(p, 'course.staff.manage', c.departmentId);
    const row = c.staff.find((x) => x.userId === userId);
    if (!row) throw AppError.notFound('Course staff');
    if (
      row.role === 'TEACHER' &&
      c.status === 'PUBLISHED' &&
      c.staff.filter((x) => x.role === 'TEACHER').length === 1
    )
      throw new AppError(
        ErrorCode.CONFLICT,
        'A published course needs a teacher. Reassign it instead.',
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.courseStaff.delete({ where: { courseId_userId: { courseId: id, userId } } });
      await this.log(
        s,
        meta,
        'course.staff.removed',
        id,
        { userId, role: row.role },
        undefined,
        tx,
      );
    });
  }

  /** Hands one teacher's place on a course to another (leave, timetable change). */
  async reassign(p: Principal, id: string, b: Out<typeof ReassignSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    const c = await this.courseOf(s, id);
    this.assertCan(p, 'course.staff.manage', c.departmentId);
    const from = c.staff.find((x) => x.userId === b.fromUserId);
    if (!from)
      throw AppError.validation([
        { path: 'fromUserId', code: 'invalid', message: 'That person doesn’t teach this course.' },
      ]);
    if (b.fromUserId === b.toUserId)
      throw AppError.validation([
        { path: 'toUserId', code: 'same', message: 'Pick someone else.' },
      ]);
    await this.activeTeacher(s, b.toUserId, 'toUserId');
    await this.prisma.$transaction(async (tx) => {
      await tx.courseStaff.delete({
        where: { courseId_userId: { courseId: id, userId: b.fromUserId } },
      });
      await tx.courseStaff.upsert({
        where: { courseId_userId: { courseId: id, userId: b.toUserId } },
        create: { courseId: id, userId: b.toUserId, role: from.role },
        update: { role: from.role },
      });
      await this.log(
        s,
        meta,
        'course.staff.reassigned',
        id,
        { userId: b.fromUserId, role: from.role },
        { userId: b.toUserId, role: from.role },
        tx,
      );
    });
  }

  async enrol(p: Principal, id: string, b: Out<typeof AdminEnrolSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    const c = await this.courseOf(s, id);
    this.assertCan(p, 'course.enrolment.manage', c.departmentId);
    if (c.status === 'ARCHIVED') throw AppError.invalidTransition('archived', 'enrol students');
    const ids = new Set(b.studentIds);
    if (b.batchId) {
      const batch = await this.prisma.batch.findFirst({
        where: { id: b.batchId, archivedAt: null },
        include: { program: true },
      });
      if (!batch || !inScope(s, batch.program.departmentId))
        throw AppError.validation([
          { path: 'batchId', code: 'invalid', message: 'Pick an active class.' },
        ]);
      const st = await this.prisma.studentProfile.findMany({
        where: { batchId: batch.id, user: { status: 'ACTIVE' } },
        select: { userId: true },
      });
      for (const x of st) ids.add(x.userId);
    }
    if (!ids.size)
      throw AppError.validation([
        { path: 'studentIds', code: 'required', message: 'Pick students or a class.' },
      ]);
    const students = await this.prisma.user.findMany({
      where: {
        id: { in: [...ids] },
        institutionId: s.institutionId,
        status: 'ACTIVE',
        studentProfile: { isNot: null },
      },
      select: { id: true },
    });
    if (students.length !== ids.size)
      throw AppError.validation([
        { path: 'studentIds', code: 'invalid', message: 'Some of these aren’t active students.' },
      ]);
    return this.prisma.$transaction(async (tx) => {
      let added = 0;
      for (const st of students) {
        const e = await tx.courseEnrolment.findUnique({
          where: { courseId_userId: { courseId: id, userId: st.id } },
        });
        if (e?.status === 'ACTIVE') continue;
        if (e) await tx.courseEnrolment.update({ where: { id: e.id }, data: { status: 'ACTIVE' } });
        else await tx.courseEnrolment.create({ data: { courseId: id, userId: st.id } });
        added++;
      }
      await this.log(
        s,
        meta,
        'course.enrolled',
        id,
        undefined,
        { added, batchId: b.batchId, requested: ids.size },
        tx,
      );
      return { added, alreadyEnrolled: ids.size - added };
    });
  }

  async setEnrolmentStatus(
    p: Principal,
    id: string,
    userId: string,
    status: 'ACTIVE' | 'SUSPENDED' | 'WITHDRAWN' | 'COMPLETED',
    meta: RequestMeta,
  ) {
    const s = adminScope(p);
    const c = await this.courseOf(s, id);
    this.assertCan(p, 'course.enrolment.manage', c.departmentId);
    const e = await this.prisma.courseEnrolment.findUnique({
      where: { courseId_userId: { courseId: id, userId } },
    });
    if (!e) throw AppError.notFound('Enrolment');
    if (e.status === status) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.courseEnrolment.update({ where: { id: e.id }, data: { status } });
      await this.log(
        s,
        meta,
        'course.enrolment.status',
        id,
        { userId, status: e.status },
        { userId, status },
        tx,
      );
    });
  }

  /** Every teacher in scope with courses, class sizes, sessions and work waiting. */
  async workload(p: Principal): Promise<TeacherWorkloadRow[]> {
    const s = adminScope(p);
    const now = new Date();
    const week = new Date(now.getTime() + 7 * 864e5);
    const month = new Date(now.getTime() - 30 * 864e5);
    const teachers = await this.prisma.user.findMany({
      where: {
        institutionId: s.institutionId,
        roleAssignments: { some: { role: 'TEACHER' } },
        status: { in: ['ACTIVE', 'SUSPENDED'] },
        ...(s.full ? {} : { staffProfile: { departmentId: { in: s.departmentIds } } }),
      },
      include: {
        staffProfile: { include: { department: true } },
        courseStaff: {
          where: { course: { status: { not: 'ARCHIVED' } } },
          include: {
            course: {
              select: {
                id: true,
                _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
              },
            },
          },
        },
      },
      orderBy: { fullName: 'asc' },
    });
    const allCourses = [...new Set(teachers.flatMap((t) => t.courseStaff.map((c) => c.courseId)))];
    const [upcoming, taken, subs, labs, actions] = await Promise.all([
      this.prisma.classSession.groupBy({
        by: ['courseId'],
        where: { courseId: { in: allCourses }, startsAt: { gte: now, lt: week } },
        _count: true,
      }),
      this.prisma.classSession.groupBy({
        by: ['takenById'],
        where: { takenAt: { gte: month }, takenById: { in: teachers.map((t) => t.id) } },
        _count: true,
      }),
      this.prisma.submission.findMany({
        where: { status: 'SUBMITTED', assignment: { activity: { courseId: { in: allCourses } } } },
        select: { assignment: { select: { activity: { select: { courseId: true } } } } },
      }),
      this.prisma.labSubmission.findMany({
        where: {
          status: { in: ['SUBMITTED', 'IN_REVIEW'] },
          experiment: { activity: { courseId: { in: allCourses } } },
        },
        select: { experiment: { select: { activity: { select: { courseId: true } } } } },
      }),
      this.prisma.auditEvent.groupBy({
        by: ['actorId'],
        where: { at: { gte: month }, actorId: { in: teachers.map((t) => t.id) } },
        _count: true,
      }),
    ]);
    const waiting = new Map<string, number>();
    for (const x of subs)
      waiting.set(
        x.assignment.activity.courseId,
        (waiting.get(x.assignment.activity.courseId) ?? 0) + 1,
      );
    for (const x of labs)
      waiting.set(
        x.experiment.activity.courseId,
        (waiting.get(x.experiment.activity.courseId) ?? 0) + 1,
      );
    return teachers.map((t) => {
      const mine = t.courseStaff;
      const teaching = mine.filter((c) => c.role === 'TEACHER');
      return {
        teacher: {
          ...personRef(t),
          employeeNo: t.staffProfile?.employeeNo ?? null,
          status: t.status,
        },
        department: t.staffProfile?.department ? deptRef(t.staffProfile.department) : null,
        courses: teaching.length,
        assisting: mine.length - teaching.length,
        students: mine.reduce((a, c) => a + c.course._count.enrolments, 0),
        sessionsWeek: mine.reduce(
          (a, c) => a + (upcoming.find((u) => u.courseId === c.courseId)?._count ?? 0),
          0,
        ),
        sessionsTaken30: taken.find((x) => x.takenById === t.id)?._count ?? 0,
        toReview: teaching.reduce((a, c) => a + (waiting.get(c.courseId) ?? 0), 0),
        lastLoginAt: t.lastLoginAt?.toISOString() ?? null,
        actions30: actions.find((a) => a.actorId === t.id)?._count ?? 0,
      };
    });
  }
}
