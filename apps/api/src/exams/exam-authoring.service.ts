import { Injectable } from '@nestjs/common';
import type { ExamDraftSchema, TeacherExam, TeacherExamItem } from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Principal } from '../iam/principal.js';
import { SettingsService } from '../settings/settings.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { asKey, courseRef, markComponents, needsReview, totalOf } from './exam-common.js';

type Draft = z.output<typeof ExamDraftSchema>;

/**
 * Building and publishing exams. Only teachers of the course may touch its exams. While no
 * student has started, everything can change; once anyone starts, the paper and timing are
 * locked (the results side can still extend a student's time).
 */
@Injectable()
export class ExamAuthoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  async assertStaff(userId: string, courseId: string) {
    const staff = await this.prisma.courseStaff.findFirst({
      where: { userId, courseId, course: { status: { not: 'ARCHIVED' } } },
      include: { course: true },
    });
    if (!staff) throw AppError.notFound('Course');
    return staff.course;
  }

  /** The exam, if the caller teaches its course. */
  async examFor(userId: string, examId: string) {
    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      include: {
        course: true,
        questions: { orderBy: { position: 'asc' } },
        _count: { select: { attempts: true } },
      },
    });
    if (!exam) throw AppError.notFound('Exam');
    await this.assertStaff(userId, exam.courseId);
    return exam;
  }

  private enrolled(courseId: string) {
    return this.prisma.courseEnrolment.count({ where: { courseId, status: 'ACTIVE' } });
  }

  async list(userId: string, courseId: string): Promise<TeacherExamItem[]> {
    await this.assertStaff(userId, courseId);
    const [exams, enrolled] = await Promise.all([
      this.prisma.exam.findMany({
        where: { courseId },
        orderBy: { opensAt: 'desc' },
        include: {
          questions: { select: { id: true, type: true, marks: true } },
          attempts: {
            select: {
              status: true,
              answers: {
                select: { questionId: true, awardedMarks: true, autoMarks: true, response: true },
              },
            },
          },
        },
      }),
      this.enrolled(courseId),
    ]);
    return exams.map((e) => ({
      id: e.id,
      title: e.title,
      status: e.status,
      opensAt: e.opensAt.toISOString(),
      closesAt: e.closesAt.toISOString(),
      durationMinutes: e.durationMinutes,
      totalMarks: totalOf(e.questions),
      questionCount: e.questions.length,
      started: e.attempts.length,
      submitted: e.attempts.filter((a) => a.status === 'SUBMITTED').length,
      needsReview: e.attempts.filter(
        (a) => a.status === 'SUBMITTED' && needsReview(e.questions, a.answers),
      ).length,
      enrolled,
    }));
  }

  async get(userId: string, examId: string): Promise<TeacherExam> {
    const e = await this.examFor(userId, examId);
    return {
      id: e.id,
      title: e.title,
      status: e.status,
      opensAt: e.opensAt.toISOString(),
      closesAt: e.closesAt.toISOString(),
      durationMinutes: e.durationMinutes,
      totalMarks: totalOf(e.questions),
      questionCount: e.questions.length,
      enrolled: await this.enrolled(e.courseId),
      course: courseRef(e.course),
      instructions: e.instructions,
      maxViolations: e.maxViolations,
      violationAction: e.violationAction,
      shuffleQuestions: e.shuffleQuestions,
      shuffleOptions: e.shuffleOptions,
      marksComponent: e.marksComponent,
      components: markComponents(e.course.assessment),
      questions: e.questions.map((q) => ({
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        options: q.options as string[],
        answer: asKey(q.answer),
        marks: Number(q.marks),
        language: q.language,
      })),
      locked: e._count.attempts > 0,
    };
  }

  private checkComponent(kind: 'THEORY' | 'PRACTICAL', key: string | null) {
    if (key && !markComponents(kind).some((c) => c.key === key))
      throw AppError.validation([
        {
          path: 'marksComponent',
          code: 'invalid',
          message: "That marks column isn't in this course.",
        },
      ]);
  }

  private async writeQuestions(tx: Tx, examId: string, d: Draft) {
    await tx.examQuestion.deleteMany({ where: { examId } });
    if (!d.questions.length) return;
    await tx.examQuestion.createMany({
      data: d.questions.map((q, i) => ({
        examId,
        position: i,
        type: q.type,
        prompt: q.prompt,
        options: q.type === 'SINGLE' || q.type === 'MULTIPLE' ? q.options : [],
        answer: (q.type === 'CODE' ? null : q.answer) as Prisma.InputJsonValue,
        marks: q.marks,
        language: q.type === 'CODE' ? q.language : null,
      })),
    });
  }

  private fields(d: Draft) {
    return {
      title: d.title,
      instructions: d.instructions,
      opensAt: new Date(d.opensAt),
      closesAt: new Date(d.closesAt),
      durationMinutes: d.durationMinutes,
      maxViolations: d.maxViolations,
      violationAction: d.violationAction,
      shuffleQuestions: d.shuffleQuestions,
      shuffleOptions: d.shuffleOptions,
      marksComponent: d.marksComponent,
    };
  }

  async create(p: Principal, courseId: string, d: Draft, meta: RequestMeta) {
    await this.settings.assertTeacherFeature(p.institutionId, 'createExams');
    const course = await this.assertStaff(p.userId, courseId);
    this.checkComponent(course.assessment, d.marksComponent);
    const id = await this.prisma.$transaction(async (tx) => {
      const exam = await tx.exam.create({
        data: { courseId, createdById: p.userId, ...this.fields(d) },
      });
      await this.writeQuestions(tx, exam.id, d);
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'exam.created',
          entityType: 'exam',
          entityId: exam.id,
          after: { title: d.title, questions: d.questions.length },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return exam.id;
    });
    return this.get(p.userId, id);
  }

  async update(p: Principal, examId: string, d: Draft, meta: RequestMeta) {
    const e = await this.examFor(p.userId, examId);
    if (e._count.attempts > 0)
      throw AppError.invalidTransition('students have started', 'change the exam');
    this.checkComponent(e.course.assessment, d.marksComponent);
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id: examId }, data: this.fields(d) });
      await this.writeQuestions(tx, examId, d);
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'exam.updated',
          entityType: 'exam',
          entityId: examId,
          after: { title: d.title, questions: d.questions.length },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.get(p.userId, examId);
  }

  async remove(p: Principal, examId: string, meta: RequestMeta) {
    const e = await this.examFor(p.userId, examId);
    if (e._count.attempts > 0)
      throw AppError.invalidTransition('students have started', 'delete the exam');
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.delete({ where: { id: examId } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'exam.deleted',
          entityType: 'exam',
          entityId: examId,
          before: { title: e.title, status: e.status },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
  }

  /** Make the exam visible to the class and tell every enrolled student. */
  async publish(p: Principal, examId: string, meta: RequestMeta) {
    const e = await this.examFor(p.userId, examId);
    if (e.status !== 'DRAFT') throw AppError.invalidTransition(e.status.toLowerCase(), 'publish');
    const errors = [];
    if (!e.questions.length)
      errors.push({ path: 'questions', code: 'required', message: 'Add at least one question.' });
    if (e.closesAt.getTime() <= Date.now())
      errors.push({ path: 'closesAt', code: 'invalid', message: 'The closing time has passed.' });
    if (errors.length) throw AppError.validation(errors, "The exam isn't ready to publish.");

    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({
        where: { id: examId },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });
      const students = await tx.courseEnrolment.findMany({
        where: { courseId: e.courseId, status: 'ACTIVE' },
        select: { userId: true },
      });
      const when = e.opensAt.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      });
      await tx.notification.createMany({
        data: students.map((s) => ({
          userId: s.userId,
          type: 'exam',
          title: `Exam scheduled: ${e.title}`,
          body: `${e.course.title} · opens ${when} · ${e.durationMinutes} min`,
          link: `/courses/${e.courseId}/exams`,
        })),
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'exam.published',
          entityType: 'exam',
          entityId: examId,
          after: { notified: students.length, total: totalOf(e.questions) },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.get(p.userId, examId);
  }

  /** Back to draft, while nobody has started. */
  async unpublish(p: Principal, examId: string, meta: RequestMeta) {
    const e = await this.examFor(p.userId, examId);
    if (e.status !== 'PUBLISHED' || e._count.attempts > 0)
      throw AppError.invalidTransition('students have started', 'unpublish');
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id: examId }, data: { status: 'DRAFT', publishedAt: null } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'exam.unpublished',
          entityType: 'exam',
          entityId: examId,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.get(p.userId, examId);
  }
}
