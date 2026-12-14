import { Injectable } from '@nestjs/common';
import type {
  ArchivedClassItem,
  ClassOptions,
  CreateClassSchema,
  EnrolCandidates,
  EnrolSchema,
  Tint,
  UpdateClassSchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCourseTeacher } from './class-data.js';

type In<T extends z.ZodType> = z.output<T>;

/**
 * Setting up a class: a teacher creates a course in their institution and becomes its
 * teacher, configures it, decides who takes it, and publishes it. Students see a course only
 * while it is PUBLISHED and their enrolment is ACTIVE, so a class can be prepared as a draft.
 * Leaving a class marks the enrolment WITHDRAWN; the student's records stay.
 */
@Injectable()
export class ClassManageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private assertTeacher(p: Principal) {
    if (!p.roles.some((r) => r.role === 'TEACHER')) {
      throw AppError.forbidden('Only teachers can create courses.');
    }
  }

  /** Classes the caller taught that are archived, newest first, so they can be restored. */
  async archived(userId: string): Promise<ArchivedClassItem[]> {
    const rows = await this.prisma.courseStaff.findMany({
      where: { userId, course: { status: 'ARCHIVED' } },
      include: {
        course: {
          include: {
            semester: { select: { label: true } },
            _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
          },
        },
      },
      orderBy: { course: { updatedAt: 'desc' } },
    });
    return rows.map(({ course: c, role }) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      tint: c.tint as Tint,
      semester: c.semester.label,
      role,
      students: c._count.enrolments,
      archivedAt: c.updatedAt.toISOString(),
    }));
  }

  async options(p: Principal): Promise<ClassOptions> {
    this.assertTeacher(p);
    const today = new Date();
    const [departments, semesters, profile] = await Promise.all([
      this.prisma.department.findMany({
        where: { institutionId: p.institutionId, archivedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true, code: true, name: true },
      }),
      this.prisma.semester.findMany({
        where: {
          academicYear: { institutionId: p.institutionId },
          status: { in: ['PLANNED', 'ACTIVE'] },
        },
        include: { academicYear: { select: { label: true } } },
        orderBy: [{ startsOn: 'asc' }],
      }),
      this.prisma.staffProfile.findUnique({ where: { userId: p.userId } }),
    ]);
    return {
      departments,
      semesters: semesters.map((s) => ({
        id: s.id,
        label: s.label,
        year: s.academicYear.label,
        current: s.startsOn <= today && s.endsOn >= today,
      })),
      departmentId: profile?.departmentId ?? null,
    };
  }

  private async assertCodeFree(semesterId: string, code: string, exceptId?: string) {
    const clash = await this.prisma.course.findFirst({
      where: { semesterId, code, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
    if (clash) {
      throw AppError.validation([
        { path: 'code', code: 'duplicate', message: `${code} already exists this semester.` },
      ]);
    }
  }

  async create(p: Principal, body: In<typeof CreateClassSchema>, meta: RequestMeta) {
    this.assertTeacher(p);
    const [department, semester] = await Promise.all([
      this.prisma.department.findFirst({
        where: { id: body.departmentId, institutionId: p.institutionId, archivedAt: null },
      }),
      this.prisma.semester.findFirst({
        where: {
          id: body.semesterId,
          academicYear: { institutionId: p.institutionId },
          status: { in: ['PLANNED', 'ACTIVE'] },
        },
      }),
    ]);
    const errors = [
      ...(department
        ? []
        : [{ path: 'departmentId', code: 'invalid', message: 'Choose a department.' }]),
      ...(semester ? [] : [{ path: 'semesterId', code: 'invalid', message: 'Choose a semester.' }]),
    ];
    if (errors.length) throw AppError.validation(errors);
    await this.assertCodeFree(body.semesterId, body.code);

    return this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          institutionId: p.institutionId,
          departmentId: body.departmentId,
          semesterId: body.semesterId,
          code: body.code,
          title: body.title,
          description: body.description,
          credits: body.credits,
          assessment: body.kind,
          tint: body.tint,
          status: 'DRAFT',
          staff: { create: { userId: p.userId, role: 'TEACHER' } },
        },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'course.created',
          entityType: 'course',
          entityId: course.id,
          after: { code: course.code, title: course.title, kind: body.kind },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return { id: course.id };
    });
  }

  async update(p: Principal, id: string, body: In<typeof UpdateClassSchema>, meta: RequestMeta) {
    await assertCourseTeacher(this.prisma, p.userId, id);
    const before = await this.prisma.course.findUniqueOrThrow({ where: { id } });
    if (body.code && body.code !== before.code)
      await this.assertCodeFree(before.semesterId, body.code, id);
    const opening = body.status === 'PUBLISHED' && before.status !== 'PUBLISHED';

    await this.prisma.$transaction(async (tx) => {
      const after = await tx.course.update({ where: { id }, data: body });
      if (opening) {
        const students = await tx.courseEnrolment.findMany({
          where: { courseId: id, status: 'ACTIVE' },
          select: { userId: true },
        });
        if (students.length) {
          await tx.notification.createMany({
            data: students.map((s) => ({
              userId: s.userId,
              type: 'course',
              title: `${after.code} is open`,
              body: after.title,
              link: `/courses/${id}`,
            })),
          });
        }
      }
      const changed = Object.keys(body) as (keyof typeof body)[];
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action:
            body.status && body.status !== before.status
              ? `course.${body.status.toLowerCase()}`
              : 'course.updated',
          entityType: 'course',
          entityId: id,
          before: Object.fromEntries(changed.map((k) => [k, before[k]])),
          after: body,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }

  /* ───────────── Enrolment ───────────── */

  async candidates(userId: string, courseId: string, q: string): Promise<EnrolCandidates> {
    await assertCourseTeacher(this.prisma, userId, courseId);
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: courseId } });
    const enrolled = new Set(
      (
        await this.prisma.courseEnrolment.findMany({
          where: { courseId, status: 'ACTIVE' },
          select: { userId: true },
        })
      ).map((e) => e.userId),
    );
    const term = q.trim();
    const [students, batches] = await Promise.all([
      this.prisma.studentProfile.findMany({
        where: {
          institutionId: course.institutionId,
          userId: { notIn: [...enrolled] },
          user: { status: { in: ['INVITED', 'ACTIVE'] } },
          ...(term
            ? {
                OR: [
                  { registrationNo: { contains: term, mode: 'insensitive' } },
                  { user: { fullName: { contains: term, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        include: { user: { select: { id: true, fullName: true } }, batch: true },
        orderBy: { registrationNo: 'asc' },
        take: 40,
      }),
      this.prisma.batch.findMany({
        where: {
          archivedAt: null,
          program: { department: { institutionId: course.institutionId } },
        },
        include: { students: { select: { userId: true } } },
        orderBy: { label: 'asc' },
      }),
    ]);
    return {
      students: students.map((s) => ({
        id: s.user.id,
        fullName: s.user.fullName,
        registrationNo: s.registrationNo,
        batch: s.batch ? `${s.batch.label} ${s.batch.section}` : null,
      })),
      batches: batches
        .filter((b) => b.students.length)
        .map((b) => ({
          id: b.id,
          label: `${b.label} ${b.section}`,
          students: b.students.length,
          notEnrolled: b.students.filter((s) => !enrolled.has(s.userId)).length,
        })),
    };
  }

  async enrol(p: Principal, courseId: string, body: In<typeof EnrolSchema>, meta: RequestMeta) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const course = await this.prisma.course.findUniqueOrThrow({ where: { id: courseId } });
    const ids = new Set(body.studentIds);
    if (body.batchId) {
      const batch = await this.prisma.batch.findFirst({
        where: {
          id: body.batchId,
          program: { department: { institutionId: course.institutionId } },
        },
        include: { students: { select: { userId: true } } },
      });
      if (!batch) {
        throw AppError.validation([
          { path: 'batchId', code: 'invalid', message: 'Choose a batch.' },
        ]);
      }
      for (const s of batch.students) ids.add(s.userId);
    }
    const valid = await this.prisma.studentProfile.findMany({
      where: { userId: { in: [...ids] }, institutionId: course.institutionId },
      select: { userId: true },
    });
    if (valid.length !== ids.size) {
      throw AppError.validation([
        { path: 'studentIds', code: 'invalid', message: 'Some of these are not students here.' },
      ]);
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.courseEnrolment.findMany({
        where: { courseId, userId: { in: [...ids] } },
      });
      const active = new Set(existing.filter((e) => e.status === 'ACTIVE').map((e) => e.userId));
      const added = [...ids].filter((id) => !active.has(id));
      for (const userId of added) {
        await tx.courseEnrolment.upsert({
          where: { courseId_userId: { courseId, userId } },
          update: { status: 'ACTIVE', enrolledAt: new Date() },
          create: { courseId, userId },
        });
      }
      if (added.length && course.status === 'PUBLISHED') {
        await tx.notification.createMany({
          data: added.map((userId) => ({
            userId,
            type: 'course',
            title: `You've been added to ${course.code}`,
            body: course.title,
            link: `/courses/${courseId}`,
          })),
        });
      }
      if (added.length) {
        await this.audit.record(
          {
            institutionId: p.institutionId,
            actorId: p.userId,
            action: 'enrolment.added',
            entityType: 'course',
            entityId: courseId,
            after: { studentIds: added, batchId: body.batchId },
            ip: meta.ip,
            traceId: meta.traceId,
          },
          tx,
        );
      }
      return { added: added.length, alreadyEnrolled: ids.size - added.length };
    });
  }

  async unenrol(p: Principal, courseId: string, studentId: string, meta: RequestMeta) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    const e = await this.prisma.courseEnrolment.findUnique({
      where: { courseId_userId: { courseId, userId: studentId } },
    });
    if (!e || e.status !== 'ACTIVE') throw AppError.notFound('Student');
    await this.prisma.$transaction(async (tx) => {
      await tx.courseEnrolment.update({ where: { id: e.id }, data: { status: 'WITHDRAWN' } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'enrolment.withdrawn',
          entityType: 'course',
          entityId: courseId,
          before: { studentId, status: 'ACTIVE' },
          after: { studentId, status: 'WITHDRAWN' },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { removed: 1 };
  }
}
