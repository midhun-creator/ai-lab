import { Injectable } from '@nestjs/common';
import type {
  ExamAttemptReview,
  ExamEventItem,
  ExamEventType,
  ExamMonitor,
  ExtendAttemptRequest,
  FieldError,
  GradeExamAttemptSchema,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExamAuthoringService } from './exam-authoring.service.js';
import {
  answerMarks,
  asKey,
  asResponse,
  courseRef,
  markComponents,
  needsReview,
  num,
  ONLINE_MS,
  totalOf,
} from './exam-common.js';
import { ExamTakingService } from './exam-taking.service.js';

type Grades = z.output<typeof GradeExamAttemptSchema>;

/**
 * What teachers see once students are in: the live monitor, each attempt with its answers and
 * proctoring timeline, grading of short and code answers, time extensions, and releasing
 * results (which also writes the score into the course's marks).
 */
@Injectable()
export class ExamResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly authoring: ExamAuthoringService,
    private readonly taking: ExamTakingService,
  ) {}

  private examHeader(e: Awaited<ReturnType<ExamAuthoringService['examFor']>>): ExamMonitor['exam'] {
    return {
      id: e.id,
      title: e.title,
      status: e.status,
      opensAt: e.opensAt.toISOString(),
      closesAt: e.closesAt.toISOString(),
      durationMinutes: e.durationMinutes,
      totalMarks: totalOf(e.questions),
      maxViolations: e.maxViolations,
      marksComponent: e.marksComponent,
      questionCount: e.questions.length,
      course: courseRef(e.course),
    };
  }

  async monitor(userId: string, examId: string): Promise<ExamMonitor> {
    const e = await this.authoring.examFor(userId, examId);
    await this.taking.closeExpired({ examId });
    const [students, attempts] = await Promise.all([
      this.prisma.courseEnrolment.findMany({
        where: { courseId: e.courseId, status: 'ACTIVE' },
        include: { user: { include: { studentProfile: { select: { registrationNo: true } } } } },
      }),
      this.prisma.examAttempt.findMany({
        where: { examId },
        include: {
          answers: {
            select: { questionId: true, response: true, awardedMarks: true, autoMarks: true },
          },
        },
      }),
    ]);
    const byStudent = new Map(attempts.map((a) => [a.studentId, a]));
    const now = Date.now();
    const rows = students
      .map(({ user: u }) => {
        const a = byStudent.get(u.id);
        return {
          attemptId: a?.id ?? null,
          student: {
            id: u.id,
            name: u.fullName,
            registerNo: u.studentProfile?.registrationNo ?? null,
          },
          state: !a ? 'not_started' : a.status === 'IN_PROGRESS' ? 'in_progress' : 'submitted',
          startedAt: a?.startedAt.toISOString() ?? null,
          submittedAt: a?.submittedAt?.toISOString() ?? null,
          deadlineAt: a?.deadlineAt.toISOString() ?? null,
          submitReason: a?.submitReason ?? null,
          answered: a?.answers.filter((x) => asResponse(x.response) !== null).length ?? 0,
          violationCount: a?.violationCount ?? 0,
          online: !!a && a.status === 'IN_PROGRESS' && now - a.lastSeenAt.getTime() < ONLINE_MS,
          score: num(a?.score),
          needsReview: !!a && a.status === 'SUBMITTED' && needsReview(e.questions, a.answers),
        } satisfies ExamMonitor['rows'][number];
      })
      .sort((x, y) =>
        (x.student.registerNo ?? x.student.name).localeCompare(
          y.student.registerNo ?? y.student.name,
        ),
      );
    return { exam: this.examHeader(e), serverNow: new Date().toISOString(), rows };
  }

  private async attemptFor(userId: string, attemptId: string) {
    const a = await this.prisma.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        student: { include: { studentProfile: { select: { registrationNo: true } } } },
        answers: true,
        events: { orderBy: { at: 'asc' } },
      },
    });
    if (!a) throw AppError.notFound('Attempt');
    const exam = await this.authoring.examFor(userId, a.examId);
    return { a, exam };
  }

  async review(userId: string, attemptId: string): Promise<ExamAttemptReview> {
    let { a, exam } = await this.attemptFor(userId, attemptId);
    if (a.status === 'IN_PROGRESS' && (await this.taking.closeExpired({ id: a.id })))
      ({ a, exam } = await this.attemptFor(userId, attemptId));
    const answers = new Map(a.answers.map((x) => [x.questionId, x]));
    const order = new Map((a.questionOrder as string[]).map((id, i) => [id, i]));
    return {
      attemptId: a.id,
      exam: this.examHeader(exam),
      student: {
        id: a.student.id,
        name: a.student.fullName,
        registerNo: a.student.studentProfile?.registrationNo ?? null,
      },
      status: a.status,
      startedAt: a.startedAt.toISOString(),
      deadlineAt: a.deadlineAt.toISOString(),
      submittedAt: a.submittedAt?.toISOString() ?? null,
      submitReason: a.submitReason,
      violationCount: a.violationCount,
      score: num(a.score),
      // The teacher's own order (the paper as written); the student's order is kept on the attempt.
      questions: exam.questions.map((q, i) => {
        const x = answers.get(q.id);
        return {
          id: q.id,
          number: i + 1,
          type: q.type,
          prompt: q.prompt,
          options: q.options as string[],
          answer: asKey(q.answer),
          marks: Number(q.marks),
          language: q.language,
          response: asResponse(x?.response),
          autoMarks: num(x?.autoMarks),
          awardedMarks: num(x?.awardedMarks),
          feedback: x?.feedback ?? null,
          studentNumber: (order.get(q.id) ?? i) + 1,
        };
      }),
      events: a.events.map((ev): ExamEventItem => ({
        type: ev.type as ExamEventType,
        counted: ev.counted,
        at: ev.at.toISOString(),
        detail: ev.detail as ExamEventItem['detail'],
      })),
    };
  }

  async grade(p: Principal, attemptId: string, body: Grades, meta: RequestMeta) {
    const { a, exam } = await this.attemptFor(p.userId, attemptId);
    if (a.status !== 'SUBMITTED') throw AppError.invalidTransition('in progress', 'grade');
    if (exam.status === 'RESULTS_RELEASED')
      throw AppError.invalidTransition('released', 'change marks');
    const questions = new Map(exam.questions.map((q) => [q.id, q]));
    const answers = new Map(a.answers.map((x) => [x.questionId, x]));
    const errors: FieldError[] = [];
    body.grades.forEach((g, i) => {
      const q = questions.get(g.questionId);
      const path = `grades.${i}`;
      if (!q) errors.push({ path, code: 'invalid', message: "That question isn't in this exam." });
      else if (!answers.has(g.questionId) || !asResponse(answers.get(g.questionId)!.response))
        errors.push({ path, code: 'invalid', message: 'There is no answer to mark.' });
      else if (g.marks != null && g.marks > Number(q.marks))
        errors.push({ path, code: 'out_of_range', message: `Out of ${Number(q.marks)}.` });
    });
    if (errors.length) throw AppError.validation(errors);

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      for (const g of body.grades)
        await tx.examAnswer.update({
          where: { attemptId_questionId: { attemptId, questionId: g.questionId } },
          data: {
            awardedMarks: g.marks,
            feedback: g.feedback,
            gradedById: p.userId,
            gradedAt: now,
          },
        });
      const all = await tx.examAnswer.findMany({ where: { attemptId } });
      const score = all.reduce((t, x) => t + (answerMarks(x) ?? 0), 0);
      await tx.examAttempt.update({ where: { id: attemptId }, data: { score } });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'exam.graded',
          entityType: 'exam_attempt',
          entityId: attemptId,
          after: { questions: body.grades.length, score },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.review(p.userId, attemptId);
  }

  /**
   * More time for one student: added to a running attempt, or (after submission) the attempt
   * reopens for that many minutes with its violation count cleared. Always recorded with a reason.
   */
  async extend(p: Principal, attemptId: string, body: ExtendAttemptRequest, meta: RequestMeta) {
    const { a, exam } = await this.attemptFor(p.userId, attemptId);
    if (exam.status === 'RESULTS_RELEASED')
      throw AppError.invalidTransition('released', 'give more time');
    const minutes = body.minutes;
    const reopening = a.status === 'SUBMITTED';
    const deadlineAt = reopening
      ? new Date(Date.now() + minutes * 60_000)
      : new Date(Math.max(a.deadlineAt.getTime(), Date.now()) + minutes * 60_000);
    await this.prisma.$transaction(async (tx) => {
      await tx.examAttempt.update({
        where: { id: attemptId },
        data: reopening
          ? {
              status: 'IN_PROGRESS',
              deadlineAt,
              submittedAt: null,
              submitReason: null,
              violationCount: 0,
            }
          : { deadlineAt },
      });
      await tx.examEvent.create({
        data: {
          attemptId,
          type: reopening ? 'reopened' : 'extended',
          detail: { minutes },
        },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: reopening ? 'exam.attempt_reopened' : 'exam.attempt_extended',
          entityType: 'exam_attempt',
          entityId: attemptId,
          before: { status: a.status, deadlineAt: a.deadlineAt.toISOString() },
          after: { deadlineAt: deadlineAt.toISOString(), minutes },
          reason: body.reason,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.review(p.userId, attemptId);
  }

  /**
   * Show students their scores. Needs the exam closed, nobody still writing and every short or
   * code answer marked. The score goes into the chosen marks column, scaled to its maximum in
   * half marks.
   */
  async release(p: Principal, examId: string, meta: RequestMeta) {
    const e = await this.authoring.examFor(p.userId, examId);
    if (e.status !== 'PUBLISHED')
      throw AppError.invalidTransition(e.status.toLowerCase(), 'release results');
    await this.taking.closeExpired({ examId });
    const attempts = await this.prisma.examAttempt.findMany({
      where: { examId },
      include: { answers: true },
    });
    const errors: FieldError[] = [];
    if (Date.now() < e.closesAt.getTime())
      errors.push({ path: 'closesAt', code: 'invalid', message: 'The exam is still open.' });
    if (attempts.some((a) => a.status === 'IN_PROGRESS'))
      errors.push({ path: 'attempts', code: 'invalid', message: 'A student is still writing.' });
    const pending = attempts.filter((a) => needsReview(e.questions, a.answers)).length;
    if (pending)
      errors.push({
        path: 'attempts',
        code: 'invalid',
        message: `${pending} attempt${pending === 1 ? '' : 's'} still need${pending === 1 ? 's' : ''} marks.`,
      });
    if (errors.length) throw AppError.validation(errors, "Results can't be released yet.");

    const total = totalOf(e.questions);
    const component = e.marksComponent
      ? markComponents(e.course.assessment).find((c) => c.key === e.marksComponent)
      : undefined;

    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({
        where: { id: examId },
        data: { status: 'RESULTS_RELEASED', releasedAt: new Date() },
      });
      if (component && total > 0)
        for (const a of attempts) {
          const marks = Math.round(((num(a.score) ?? 0) / total) * component.max * 2) / 2;
          const id = { courseId: e.courseId, studentId: a.studentId, component: component.key };
          await tx.assessmentMark.upsert({
            where: { courseId_studentId_component: id },
            create: { ...id, marks, updatedById: p.userId },
            update: { marks, updatedById: p.userId },
          });
        }
      await tx.notification.createMany({
        data: attempts.map((a) => ({
          userId: a.studentId,
          type: 'marks',
          title: `Results out: ${e.title}`,
          body: `${e.course.title} · ${num(a.score) ?? 0} / ${total}`,
          link: `/courses/${e.courseId}/exams`,
        })),
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'exam.results_released',
          entityType: 'exam',
          entityId: examId,
          after: { attempts: attempts.length, marksComponent: component?.key ?? null },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.monitor(p.userId, examId);
  }
}
