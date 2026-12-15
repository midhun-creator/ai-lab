import { Injectable } from '@nestjs/common';
import {
  type CreateAssignmentSchema,
  ErrorCode,
  type UpdateAssignmentSchema,
  type TeacherAssignments,
  type Tint,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { fileRef } from '../files/files.service.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCourseTeacher } from './class-data.js';
import { SettingsService } from '../settings/settings.service.js';

type CreateAssignment = z.output<typeof CreateAssignmentSchema>;

const ref = (c: { id: string; code: string; title: string; tint: string }) => ({
  id: c.id,
  code: c.code,
  title: c.title,
  tint: c.tint as Tint,
});

/** Assignments in the courses a teacher teaches: list them and set new ones. */
@Injectable()
export class TeacherAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  async overview(userId: string): Promise<TeacherAssignments> {
    const staff = await this.prisma.courseStaff.findMany({
      where: { userId, course: { status: { not: 'ARCHIVED' } } },
      include: {
        course: {
          include: {
            sections: { orderBy: { position: 'asc' }, select: { id: true, title: true } },
          },
        },
      },
      orderBy: { course: { code: 'asc' } },
    });
    const courseIds = staff.map((s) => s.courseId);
    const [activities, submitted, enrolled] = await Promise.all([
      this.prisma.activity.findMany({
        where: { courseId: { in: courseIds }, type: 'ASSIGNMENT' },
        include: {
          course: true,
          section: { select: { id: true, title: true } },
          assignment: { include: { questionFile: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.submission.groupBy({
        by: ['assignmentId'],
        where: {
          assignment: { activity: { courseId: { in: courseIds } } },
          currentVersionNo: { gt: 0 },
        },
        _count: { _all: true },
      }),
      this.prisma.courseEnrolment.groupBy({
        by: ['courseId'],
        where: { courseId: { in: courseIds }, status: 'ACTIVE' },
        _count: { _all: true },
      }),
    ]);
    const submittedBy = new Map(submitted.map((s) => [s.assignmentId, s._count._all]));
    const enrolledIn = new Map(enrolled.map((e) => [e.courseId, e._count._all]));

    return {
      courses: staff.map((s) => ({ ...ref(s.course), modules: s.course.sections })),
      assignments: activities
        .filter((a) => a.assignment)
        .map((a) => ({
          id: a.id,
          title: a.title,
          course: ref(a.course),
          module: a.section,
          dueAt: a.assignment!.dueAt.toISOString(),
          maxMarks: a.assignment!.maxMarks,
          maxAttempts: a.assignment!.maxAttempts,
          instructions: a.assignment!.instructions,
          questionFile: a.assignment!.questionFile ? fileRef(a.assignment!.questionFile) : null,
          submitted: submittedBy.get(a.id) ?? 0,
          enrolled: enrolledIn.get(a.courseId) ?? 0,
        })),
    };
  }

  async create(p: Principal, body: CreateAssignment, meta: RequestMeta): Promise<{ id: string }> {
    const staff = await this.prisma.courseStaff.findUnique({
      where: { courseId_userId: { courseId: body.courseId, userId: p.userId } },
      include: { course: true },
    });
    if (!staff) throw AppError.forbidden('You can only set assignments in courses you teach.');
    const section = await this.prisma.courseSection.findFirst({
      where: { id: body.sectionId, courseId: body.courseId },
    });
    if (!section) {
      throw AppError.validation([
        { path: 'sectionId', code: 'invalid', message: 'Choose a module of this course.' },
      ]);
    }
    const now = new Date();
    const dueAt = new Date(body.dueAt);
    if (dueAt <= now) {
      throw AppError.validation([
        { path: 'dueAt', code: 'too_small', message: 'The due date must be in the future.' },
      ]);
    }

    let questionFileId: string | null = null;
    if (body.questions.kind === 'PDF') {
      const file = await this.prisma.storedFile.findFirst({
        where: {
          id: body.questions.fileId,
          uploadedById: p.userId,
          purpose: 'ASSIGNMENT_QUESTION',
        },
        include: { _count: { select: { assignments: true } } },
      });
      if (!file || file._count.assignments > 0) {
        throw AppError.validation([
          {
            path: 'questions.fileId',
            code: 'invalid',
            message: 'Upload the question paper again.',
          },
        ]);
      }
      questionFileId = file.id;
    }
    const instructions = body.questions.kind === 'TEXT' ? body.questions.text : body.questions.note;

    const { academic } = await this.settings.get(p.institutionId);
    const activity = await this.prisma.$transaction(async (tx) => {
      const last = await tx.activity.aggregate({
        where: { sectionId: section.id },
        _max: { position: true },
      });
      const created = await tx.activity.create({
        data: {
          courseId: body.courseId,
          sectionId: section.id,
          type: 'ASSIGNMENT',
          title: body.title,
          position: (last._max.position ?? 0) + 1,
          status: 'PUBLISHED',
          assignment: {
            create: {
              instructions,
              questionFileId,
              opensAt: now,
              dueAt,
              cutoffAt: dueAt,
              maxMarks: body.maxMarks,
              maxAttempts: body.maxAttempts ?? academic.defaultMaxAttempts,
              latePolicy: {
                penaltyPerDayPct: academic.latePenaltyPerDayPct,
                maxPenaltyPct: academic.maxLatePenaltyPct,
              },
            },
          },
        },
      });
      // Students hear about it once they can open it: the class and its module are published.
      const students =
        section.status === 'PUBLISHED'
          ? await tx.courseEnrolment.findMany({
              where: { courseId: body.courseId, status: 'ACTIVE', course: { status: 'PUBLISHED' } },
              select: { userId: true },
            })
          : [];
      await tx.notification.createMany({
        data: students.map((s) => ({
          userId: s.userId,
          type: 'assignment',
          title: `New assignment: ${body.title}`,
          body: `${staff.course.title} · ${body.maxMarks} marks`,
          link: `/assignments/${created.id}`,
        })),
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'assignment.created',
          entityType: 'activity',
          entityId: created.id,
          after: { courseId: body.courseId, questions: body.questions.kind, dueAt: body.dueAt },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return created;
    });
    if (!activity) throw new AppError(ErrorCode.INTERNAL);
    return { id: activity.id };
  }

  /**
   * Change an assignment the class already has. Moving the deadline tells the class; marks
   * can't go below a grade already given; a new question PDF replaces the old one.
   */
  async update(
    p: Principal,
    id: string,
    body: z.output<typeof UpdateAssignmentSchema>,
    meta: RequestMeta,
  ) {
    const a = await this.prisma.assignment.findUnique({
      where: { activityId: id },
      include: { activity: { include: { course: true } } },
    });
    if (!a) throw AppError.notFound('Assignment');
    await assertCourseTeacher(this.prisma, p.userId, a.activity.courseId);

    const errors = [];
    const dueAt = body.dueAt ? new Date(body.dueAt) : undefined;
    const moved = dueAt && dueAt.getTime() !== a.dueAt.getTime();
    if (moved && dueAt <= new Date()) {
      errors.push({
        path: 'dueAt',
        code: 'too_small',
        message: 'The due date must be in the future.',
      });
    }
    if (body.maxMarks !== undefined) {
      const top = await this.prisma.submissionReview.aggregate({
        where: { submission: { assignmentId: id }, score: { not: null } },
        _max: { score: true },
      });
      const given = top._max.score ? Number(top._max.score) : 0;
      if (body.maxMarks < given) {
        errors.push({
          path: 'maxMarks',
          code: 'too_small',
          message: `A student already has ${given}; marks can't go below that.`,
        });
      }
    }
    let questionFileId: string | undefined;
    if (body.fileId && body.fileId !== a.questionFileId) {
      const f = await this.prisma.storedFile.findFirst({
        where: { id: body.fileId, uploadedById: p.userId, purpose: 'ASSIGNMENT_QUESTION' },
        include: { _count: { select: { assignments: true } } },
      });
      if (!f || f._count.assignments > 0) {
        errors.push({
          path: 'fileId',
          code: 'invalid',
          message: 'Upload the question paper again.',
        });
      } else questionFileId = f.id;
    }
    if (
      !body.fileId &&
      !a.questionFileId &&
      body.instructions !== undefined &&
      !body.instructions
    ) {
      errors.push({
        path: 'instructions',
        code: 'too_small',
        message: 'Type or paste the questions.',
      });
    }
    if (errors.length) throw AppError.validation(errors);

    await this.prisma.$transaction(async (tx) => {
      if (body.title !== undefined) {
        await tx.activity.update({ where: { id }, data: { title: body.title } });
      }
      await tx.assignment.update({
        where: { activityId: id },
        data: {
          ...(dueAt ? { dueAt, cutoffAt: dueAt } : {}),
          ...(body.maxMarks !== undefined ? { maxMarks: body.maxMarks } : {}),
          ...(body.maxAttempts !== undefined ? { maxAttempts: body.maxAttempts } : {}),
          ...(body.instructions !== undefined ? { instructions: body.instructions } : {}),
          ...(questionFileId ? { questionFileId } : {}),
        },
      });
      if (moved && a.activity.status === 'PUBLISHED') {
        const students = await tx.courseEnrolment.findMany({
          where: {
            courseId: a.activity.courseId,
            status: 'ACTIVE',
            course: { status: 'PUBLISHED' },
          },
          select: { userId: true },
        });
        await tx.notification.createMany({
          data: students.map((s) => ({
            userId: s.userId,
            type: 'deadline',
            title: `New due date: ${body.title ?? a.activity.title}`,
            body: `${a.activity.course.code} · ${a.activity.course.title}`,
            link: `/assignments/${id}`,
          })),
        });
      }
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'assignment.updated',
          entityType: 'activity',
          entityId: id,
          before: {
            dueAt: a.dueAt.toISOString(),
            maxMarks: a.maxMarks,
            maxAttempts: a.maxAttempts,
            questionFileId: a.questionFileId,
          },
          after: { ...body, questionFileId },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { id };
  }
}
