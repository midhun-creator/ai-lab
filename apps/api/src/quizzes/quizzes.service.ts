import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type QuizAnswersSchema,
  type QuizAttemptReview,
  type QuizAttemptRow,
  type QuizGrading,
  type QuizGradesSchema,
  type QuizListItem,
  type QuizSchema,
  type StudentQuiz,
  type StudentQuizItem,
  type TeacherQuiz,
  type TeacherQuizQuestion,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { courseRef, num } from '../exams/exam-common.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { assertCourseTeacher, staffRole } from '../teaching/class-data.js';

type QuizBody = z.output<typeof QuizSchema>;
type Answers = z.output<typeof QuizAnswersSchema>['answers'];
type Grades = z.output<typeof QuizGradesSchema>['grades'];

/** Saves and submits are accepted this long after `closesAt`, for the network. */
const GRACE_MS = 10_000;

const questionInclude = { questions: { orderBy: { position: 'asc' } } } as const;
type QuestionRow = Prisma.QuizQuestionGetPayload<object>;

const total = (qs: { marks: Prisma.Decimal | number }[]) =>
  qs.reduce((t, q) => t + Number(q.marks), 0);
const options = (j: Prisma.JsonValue) => (Array.isArray(j) ? (j as string[]) : []);
const marksOf = (a: { awardedMarks: Prisma.Decimal | null; autoMarks: Prisma.Decimal | null }) =>
  num(a.awardedMarks) ?? num(a.autoMarks);

function teacherQuestion(q: QuestionRow): TeacherQuizQuestion {
  return {
    id: q.id,
    position: q.position,
    type: q.type,
    prompt: q.prompt,
    options: options(q.options),
    correctOption: q.correctOption,
    marks: Number(q.marks),
  };
}

function gradingOf(a: { status: string; gradedAt: Date | null } | undefined | null): QuizGrading {
  if (!a) return 'NOT_STARTED';
  if (a.status !== 'SUBMITTED') return 'IN_PROGRESS';
  return a.gradedAt ? 'GRADED' : 'AWAITING_REVIEW';
}

const isOpen = (q: { closesAt: Date | null }, now = Date.now()) =>
  !q.closesAt || q.closesAt.getTime() + GRACE_MS > now;

/**
 * Course quizzes (docs/quizzes.md). Course teachers build and publish them; course staff
 * (teachers and assistants) read attempts and mark short answers; enrolled students answer
 * once. The answer key and other students' work never reach a student.
 */
@Injectable()
export class QuizzesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private log(
    p: Principal,
    meta: RequestMeta,
    action: string,
    entityId: string,
    extra: { before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue } = {},
    tx?: Tx,
  ) {
    return this.audit.record(
      {
        institutionId: p.institutionId,
        actorId: p.userId,
        action,
        entityType: 'quiz',
        entityId,
        ...extra,
        ip: meta.ip,
        traceId: meta.traceId,
      },
      tx,
    );
  }

  /* ───────────────────────── Teacher ───────────────────────── */

  private async quizForStaff(userId: string, id: string) {
    const q = await this.prisma.quiz.findUnique({
      where: { id },
      include: { ...questionInclude, course: true, _count: { select: { attempts: true } } },
    });
    if (!q) throw AppError.notFound('Quiz');
    const role = await staffRole(this.prisma, userId, q.courseId);
    return { q, role };
  }

  private async counts(quizIds: string[]) {
    const attempts = await this.prisma.quizAttempt.findMany({
      where: { quizId: { in: quizIds } },
      select: { quizId: true, status: true, gradedAt: true },
    });
    const out = new Map<string, { submitted: number; awaitingReview: number }>();
    for (const a of attempts) {
      const c = out.get(a.quizId) ?? { submitted: 0, awaitingReview: 0 };
      if (a.status === 'SUBMITTED') c.submitted++;
      if (a.status === 'SUBMITTED' && !a.gradedAt) c.awaitingReview++;
      out.set(a.quizId, c);
    }
    return out;
  }

  private listItem(
    q: Prisma.QuizGetPayload<{ include: typeof questionInclude }>,
    c: { submitted: number; awaitingReview: number } | undefined,
    students: number,
  ): QuizListItem {
    return {
      id: q.id,
      title: q.title,
      status: q.status,
      closesAt: q.closesAt?.toISOString() ?? null,
      questions: q.questions.length,
      totalMarks: total(q.questions),
      publishedAt: q.publishedAt?.toISOString() ?? null,
      resultsReleasedAt: q.resultsReleasedAt?.toISOString() ?? null,
      submitted: c?.submitted ?? 0,
      awaitingReview: c?.awaitingReview ?? 0,
      students,
    };
  }

  async list(userId: string, courseId: string): Promise<QuizListItem[]> {
    await staffRole(this.prisma, userId, courseId);
    const [quizzes, students] = await Promise.all([
      this.prisma.quiz.findMany({
        where: { courseId },
        include: questionInclude,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.courseEnrolment.count({ where: { courseId, status: 'ACTIVE' } }),
    ]);
    const counts = await this.counts(quizzes.map((q) => q.id));
    return quizzes.map((q) => this.listItem(q, counts.get(q.id), students));
  }

  async detail(userId: string, id: string): Promise<TeacherQuiz> {
    const { q, role } = await this.quizForStaff(userId, id);
    const [counts, students] = await Promise.all([
      this.counts([q.id]),
      this.prisma.courseEnrolment.count({ where: { courseId: q.courseId, status: 'ACTIVE' } }),
    ]);
    return {
      ...this.listItem(q, counts.get(q.id), students),
      course: courseRef(q.course),
      instructions: q.instructions,
      questionList: q.questions.map(teacherQuestion),
      locked: q._count.attempts > 0,
      canManage: role === 'TEACHER',
    };
  }

  private questionRows(quizId: string, body: QuizBody) {
    return body.questions.map((x, i) => ({
      quizId,
      position: i + 1,
      type: x.type,
      prompt: x.prompt,
      options: x.type === 'CHOICE' ? x.options : [],
      correctOption: x.type === 'CHOICE' ? x.correctOption : null,
      marks: x.marks,
    }));
  }

  private assertClosesLater(body: QuizBody) {
    if (body.closesAt && new Date(body.closesAt).getTime() <= Date.now())
      throw AppError.validation([
        { path: 'closesAt', code: 'too_small', message: 'The closing time must be in the future.' },
      ]);
  }

  async create(p: Principal, courseId: string, body: QuizBody, meta: RequestMeta) {
    await assertCourseTeacher(this.prisma, p.userId, courseId);
    this.assertClosesLater(body);
    return this.prisma.$transaction(async (tx) => {
      const q = await tx.quiz.create({
        data: {
          courseId,
          title: body.title,
          instructions: body.instructions,
          closesAt: body.closesAt ? new Date(body.closesAt) : null,
          createdById: p.userId,
        },
      });
      if (body.questions.length)
        await tx.quizQuestion.createMany({ data: this.questionRows(q.id, body) });
      await this.log(
        p,
        meta,
        'quiz.created',
        q.id,
        {
          after: { courseId, title: body.title, questions: body.questions.length },
        },
        tx,
      );
      return { id: q.id };
    });
  }

  /**
   * Title, instructions and closing time can change at any time; the questions only until a
   * student has started, so nobody's answers or marks are pulled from under them.
   */
  async update(p: Principal, id: string, body: QuizBody, meta: RequestMeta) {
    const { q } = await this.quizForStaff(p.userId, id);
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    const sameQuestions =
      JSON.stringify(q.questions.map((x) => this.comparable(x))) ===
      JSON.stringify(this.questionRows(q.id, body).map((x) => this.comparable(x)));
    if (q._count.attempts > 0 && !sameQuestions)
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'Students have started this quiz, so its questions can no longer change.',
      );
    if (q.status === 'PUBLISHED') this.assertReady(body.questions);
    if (body.closesAt && body.closesAt !== q.closesAt?.toISOString()) this.assertClosesLater(body);
    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.update({
        where: { id },
        data: {
          title: body.title,
          instructions: body.instructions,
          closesAt: body.closesAt ? new Date(body.closesAt) : null,
        },
      });
      if (!sameQuestions) {
        await tx.quizQuestion.deleteMany({ where: { quizId: id } });
        if (body.questions.length)
          await tx.quizQuestion.createMany({ data: this.questionRows(id, body) });
      }
      await this.log(
        p,
        meta,
        'quiz.updated',
        id,
        {
          before: { title: q.title, questions: q.questions.length },
          after: { title: body.title, questions: body.questions.length },
        },
        tx,
      );
    });
  }

  private comparable(x: {
    type: string;
    prompt: string;
    options: unknown;
    correctOption: number | null;
    marks: Prisma.Decimal | number;
  }) {
    return [x.type, x.prompt, x.options, x.correctOption, Number(x.marks)];
  }

  private assertReady(qs: { type: string }[]) {
    if (!qs.length)
      throw AppError.validation([
        { path: 'questions', code: 'too_small', message: 'Add at least one question first.' },
      ]);
  }

  async publish(p: Principal, id: string, meta: RequestMeta) {
    const { q } = await this.quizForStaff(p.userId, id);
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    if (q.status === 'PUBLISHED') return;
    this.assertReady(q.questions);
    if (q.closesAt && q.closesAt.getTime() <= Date.now())
      throw AppError.validation([
        {
          path: 'closesAt',
          code: 'too_small',
          message: 'Move the closing time into the future first.',
        },
      ]);
    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.update({
        where: { id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });
      const students = await tx.courseEnrolment.findMany({
        where: { courseId: q.courseId, status: 'ACTIVE', course: { status: 'PUBLISHED' } },
        select: { userId: true },
      });
      if (students.length)
        await tx.notification.createMany({
          data: students.map((s) => ({
            userId: s.userId,
            type: 'quiz',
            title: `New quiz in ${q.course.code}: ${q.title}`,
            body: q.closesAt ? `Closes ${q.closesAt.toISOString()}` : 'Open now',
            link: `/quizzes/${id}`,
          })),
        });
      await this.log(p, meta, 'quiz.published', id, {}, tx);
    });
  }

  /** Back to draft: only while nobody has started, so no one loses work they began. */
  async unpublish(p: Principal, id: string, meta: RequestMeta) {
    const { q } = await this.quizForStaff(p.userId, id);
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    if (q.status === 'DRAFT') return;
    if (q._count.attempts > 0)
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'Students have started this quiz, so it can no longer be hidden.',
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.update({ where: { id }, data: { status: 'DRAFT', publishedAt: null } });
      await this.log(p, meta, 'quiz.unpublished', id, {}, tx);
    });
  }

  async remove(p: Principal, id: string, meta: RequestMeta) {
    const { q } = await this.quizForStaff(p.userId, id);
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    if (q.status !== 'DRAFT' || q._count.attempts > 0)
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'Only a draft nobody has answered can be deleted.',
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.delete({ where: { id } });
      await this.log(p, meta, 'quiz.deleted', id, { before: { title: q.title } }, tx);
    });
  }

  /** Students see their marks and feedback once every submitted attempt is marked. */
  async release(p: Principal, id: string, meta: RequestMeta) {
    const { q } = await this.quizForStaff(p.userId, id);
    await assertCourseTeacher(this.prisma, p.userId, q.courseId);
    if (q.status !== 'PUBLISHED')
      throw new AppError(ErrorCode.INVALID_STATE_TRANSITION, 'Publish the quiz first.');
    const waiting = await this.prisma.quizAttempt.count({
      where: { quizId: id, status: 'SUBMITTED', gradedAt: null },
    });
    if (waiting)
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        `${waiting} submission${waiting === 1 ? ' is' : 's are'} still waiting for marks.`,
      );
    if (q.resultsReleasedAt) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.update({ where: { id }, data: { resultsReleasedAt: new Date() } });
      const done = await tx.quizAttempt.findMany({
        where: { quizId: id, status: 'SUBMITTED' },
        select: { studentId: true },
      });
      if (done.length)
        await tx.notification.createMany({
          data: done.map((a) => ({
            userId: a.studentId,
            type: 'grade',
            title: `Quiz results: ${q.title}`,
            body: `${q.course.code} · your marks and feedback are ready`,
            link: `/quizzes/${id}`,
          })),
        });
      await this.log(
        p,
        meta,
        'quiz.results_released',
        id,
        { after: { students: done.length } },
        tx,
      );
    });
  }

  async attempts(userId: string, id: string): Promise<QuizAttemptRow[]> {
    const { q } = await this.quizForStaff(userId, id);
    const [enrolled, attempts] = await Promise.all([
      this.prisma.courseEnrolment.findMany({
        where: { courseId: q.courseId, status: { in: ['ACTIVE', 'COMPLETED'] } },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              studentProfile: { select: { registrationNo: true } },
            },
          },
        },
      }),
      this.prisma.quizAttempt.findMany({ where: { quizId: id } }),
    ]);
    const byStudent = new Map(attempts.map((a) => [a.studentId, a]));
    return enrolled
      .map((e) => {
        const a = byStudent.get(e.userId);
        return {
          student: {
            id: e.user.id,
            fullName: e.user.fullName,
            registrationNo: e.user.studentProfile?.registrationNo ?? null,
          },
          attemptId: a?.id ?? null,
          grading: gradingOf(a),
          submittedAt: a?.submittedAt?.toISOString() ?? null,
          score: a?.status === 'SUBMITTED' ? num(a.score) : null,
        };
      })
      .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));
  }

  private async attemptForStaff(userId: string, attemptId: string) {
    const a = await this.prisma.quizAttempt.findUnique({
      where: { id: attemptId },
      include: {
        quiz: { include: { ...questionInclude, course: true } },
        answers: true,
        student: {
          select: {
            id: true,
            fullName: true,
            studentProfile: { select: { registrationNo: true } },
          },
        },
      },
    });
    if (!a) throw AppError.notFound('Attempt');
    await staffRole(this.prisma, userId, a.quiz.courseId);
    return a;
  }

  async attempt(userId: string, attemptId: string): Promise<QuizAttemptReview> {
    const a = await this.attemptForStaff(userId, attemptId);
    const byQ = new Map(a.answers.map((x) => [x.questionId, x]));
    return {
      id: a.id,
      quiz: {
        id: a.quiz.id,
        title: a.quiz.title,
        totalMarks: total(a.quiz.questions),
        resultsReleasedAt: a.quiz.resultsReleasedAt?.toISOString() ?? null,
      },
      course: courseRef(a.quiz.course),
      student: {
        id: a.student.id,
        fullName: a.student.fullName,
        registrationNo: a.student.studentProfile?.registrationNo ?? null,
      },
      status: a.status,
      grading: gradingOf(a),
      submittedAt: a.submittedAt?.toISOString() ?? null,
      score: a.status === 'SUBMITTED' ? num(a.score) : null,
      answers: a.quiz.questions.map((q) => {
        const x = byQ.get(q.id);
        return {
          question: teacherQuestion(q),
          choice: x?.choice ?? null,
          text: x?.text ?? null,
          autoMarks: num(x?.autoMarks ?? null),
          awardedMarks: num(x?.awardedMarks ?? null),
          feedback: x?.feedback ?? '',
        };
      }),
    };
  }

  /** Marks and feedback for written answers (or an override of a choice answer's marks). */
  async grade(p: Principal, attemptId: string, grades: Grades, meta: RequestMeta) {
    const a = await this.attemptForStaff(p.userId, attemptId);
    if (a.status !== 'SUBMITTED')
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'This attempt has not been submitted.',
      );
    const questions = new Map(a.quiz.questions.map((q) => [q.id, q]));
    const problems: { path: string; code: string; message: string }[] = [];
    grades.forEach((g, i) => {
      const q = questions.get(g.questionId);
      if (!q)
        problems.push({
          path: `grades.${i}.questionId`,
          code: 'invalid',
          message: 'Not a question of this quiz.',
        });
      else if (g.marks > Number(q.marks))
        problems.push({
          path: `grades.${i}.marks`,
          code: 'too_big',
          message: `At most ${Number(q.marks)} marks.`,
        });
    });
    if (problems.length) throw AppError.validation(problems);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const g of grades) {
        await tx.quizAnswer.upsert({
          where: { attemptId_questionId: { attemptId, questionId: g.questionId } },
          create: {
            attemptId,
            questionId: g.questionId,
            awardedMarks: g.marks,
            feedback: g.feedback,
            gradedById: p.userId,
            gradedAt: now,
          },
          update: {
            awardedMarks: g.marks,
            feedback: g.feedback,
            gradedById: p.userId,
            gradedAt: now,
          },
        });
      }
      await this.rescore(tx, attemptId, a.quiz.questions);
      await this.log(
        p,
        meta,
        'quiz.graded',
        a.quizId,
        {
          after: { attemptId, studentId: a.studentId, questions: grades.length },
        },
        tx,
      );
    });
    return this.attempt(p.userId, attemptId);
  }

  /** Score = sum of marks; graded once every answered question that needs a teacher has marks. */
  private async rescore(tx: Tx, attemptId: string, questions: QuestionRow[]) {
    const answers = await tx.quizAnswer.findMany({ where: { attemptId } });
    const byQ = new Map(answers.map((x) => [x.questionId, x]));
    let score = 0;
    let complete = true;
    for (const q of questions) {
      const x = byQ.get(q.id);
      const m = x ? marksOf(x) : null;
      const answered = !!x && (x.choice !== null || !!x.text?.trim());
      if (m !== null) score += m;
      // An unanswered question scores zero without waiting for anyone.
      else if (answered) complete = false;
    }
    await tx.quizAttempt.update({
      where: { id: attemptId },
      data: { score, gradedAt: complete ? new Date() : null },
    });
  }

  /* ───────────────────────── Student ───────────────────────── */

  private studentQuizWhere(userId: string) {
    return {
      status: 'PUBLISHED' as const,
      course: {
        status: 'PUBLISHED' as const,
        enrolments: { some: { userId, status: 'ACTIVE' as const } },
      },
    };
  }

  private studentItem(
    q: Prisma.QuizGetPayload<{ include: { course: true; questions: true } }>,
    a:
      | {
          status: string;
          submittedAt: Date | null;
          score: Prisma.Decimal | null;
          gradedAt: Date | null;
        }
      | undefined,
  ): StudentQuizItem {
    // A late submission after release shows once a teacher has marked it.
    const released = !!q.resultsReleasedAt && a?.status === 'SUBMITTED' && !!a.gradedAt;
    return {
      id: q.id,
      course: courseRef(q.course),
      title: q.title,
      closesAt: q.closesAt?.toISOString() ?? null,
      questions: q.questions.length,
      totalMarks: total(q.questions),
      state: !a ? 'NOT_STARTED' : a.status === 'SUBMITTED' ? 'SUBMITTED' : 'IN_PROGRESS',
      submittedAt: a?.submittedAt?.toISOString() ?? null,
      score: released ? num(a.score) : null,
      released,
      open: isOpen(q),
    };
  }

  async studentList(userId: string, courseId?: string): Promise<StudentQuizItem[]> {
    const quizzes = await this.prisma.quiz.findMany({
      where: { ...this.studentQuizWhere(userId), ...(courseId ? { courseId } : {}) },
      include: {
        course: true,
        questions: true,
        attempts: { where: { studentId: userId } },
      },
      orderBy: { publishedAt: 'desc' },
    });
    return quizzes.map((q) => this.studentItem(q, q.attempts[0]));
  }

  private async quizForStudent(userId: string, id: string) {
    const q = await this.prisma.quiz.findFirst({
      where: { id, ...this.studentQuizWhere(userId) },
      include: {
        course: true,
        questions: { orderBy: { position: 'asc' } },
        attempts: { where: { studentId: userId }, include: { answers: true } },
      },
    });
    // Drafts, other courses and missing quizzes look the same: not found.
    if (!q) throw AppError.notFound('Quiz');
    return q;
  }

  async studentQuiz(userId: string, id: string): Promise<StudentQuiz> {
    const q = await this.quizForStudent(userId, id);
    const a = q.attempts[0];
    const item = this.studentItem(q, a);
    const released = item.released;
    return {
      ...item,
      instructions: q.instructions,
      questionList: q.questions.map((x) => ({
        id: x.id,
        position: x.position,
        type: x.type,
        prompt: x.prompt,
        options: options(x.options),
        marks: Number(x.marks),
        correctOption: released ? x.correctOption : null,
      })),
      answers: (a?.answers ?? []).map((x) => ({
        questionId: x.questionId,
        choice: x.choice,
        text: x.text,
        marks: released ? marksOf(x) : null,
        feedback: released ? x.feedback : '',
      })),
      savedAt: a?.savedAt.toISOString() ?? null,
    };
  }

  private checkAnswers(
    questions: QuestionRow[],
    answers: Answers,
  ): Map<string, { choice: number | null; text: string | null }> {
    const byId = new Map(questions.map((q) => [q.id, q]));
    const out = new Map<string, { choice: number | null; text: string | null }>();
    const problems: { path: string; code: string; message: string }[] = [];
    answers.forEach((x, i) => {
      const q = byId.get(x.questionId);
      if (!q) {
        problems.push({
          path: `answers.${i}.questionId`,
          code: 'invalid',
          message: 'Not a question of this quiz.',
        });
        return;
      }
      if (q.type === 'CHOICE') {
        if (x.choice !== null && x.choice >= options(q.options).length)
          problems.push({
            path: `answers.${i}.choice`,
            code: 'invalid',
            message: 'Pick one of the options.',
          });
        out.set(q.id, { choice: x.choice, text: null });
      } else {
        out.set(q.id, { choice: null, text: x.text ?? '' });
      }
    });
    if (problems.length) throw AppError.validation(problems);
    return out;
  }

  private async writeAnswers(
    tx: Tx,
    attemptId: string,
    answers: Map<string, { choice: number | null; text: string | null }>,
  ) {
    for (const [questionId, v] of answers) {
      await tx.quizAnswer.upsert({
        where: { attemptId_questionId: { attemptId, questionId } },
        create: { attemptId, questionId, choice: v.choice, text: v.text },
        update: { choice: v.choice, text: v.text },
      });
    }
  }

  private assertOpen(q: { closesAt: Date | null }) {
    if (!isOpen(q)) throw new AppError(ErrorCode.INVALID_STATE_TRANSITION, 'This quiz has closed.');
  }

  /** Saves answers as the student works; the first save starts the attempt. */
  async save(userId: string, id: string, answers: Answers) {
    const q = await this.quizForStudent(userId, id);
    this.assertOpen(q);
    const checked = this.checkAnswers(q.questions, answers);
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.quizAttempt.upsert({
        where: { quizId_studentId: { quizId: id, studentId: userId } },
        create: { quizId: id, studentId: userId },
        update: {},
      });
      if (a.status === 'SUBMITTED')
        throw new AppError(
          ErrorCode.INVALID_STATE_TRANSITION,
          'You have already submitted this quiz.',
        );
      await this.writeAnswers(tx, a.id, checked);
      const saved = await tx.quizAttempt.update({
        where: { id: a.id },
        data: { savedAt: new Date() },
      });
      return { savedAt: saved.savedAt.toISOString() };
    });
  }

  /**
   * Final answers and submission in one step. Only one request can move the attempt from
   * IN_PROGRESS to SUBMITTED, so a double click or a retry never submits twice.
   */
  async submit(p: Principal, id: string, answers: Answers, meta: RequestMeta) {
    const userId = p.userId;
    const q = await this.quizForStudent(userId, id);
    this.assertOpen(q);
    const checked = this.checkAnswers(q.questions, answers);
    await this.prisma.$transaction(async (tx) => {
      const a = await tx.quizAttempt.upsert({
        where: { quizId_studentId: { quizId: id, studentId: userId } },
        create: { quizId: id, studentId: userId },
        update: {},
      });
      const now = new Date();
      const moved = await tx.quizAttempt.updateMany({
        where: { id: a.id, status: 'IN_PROGRESS' },
        data: { status: 'SUBMITTED', submittedAt: now, savedAt: now },
      });
      if (!moved.count)
        throw new AppError(
          ErrorCode.INVALID_STATE_TRANSITION,
          'You have already submitted this quiz.',
        );
      await this.writeAnswers(tx, a.id, checked);
      // Choice questions are marked now; written answers wait for a teacher.
      const stored = await tx.quizAnswer.findMany({ where: { attemptId: a.id } });
      for (const x of stored) {
        const question = q.questions.find((qq) => qq.id === x.questionId);
        if (question?.type !== 'CHOICE') continue;
        await tx.quizAnswer.update({
          where: { attemptId_questionId: { attemptId: a.id, questionId: x.questionId } },
          data: { autoMarks: x.choice === question.correctOption ? question.marks : 0 },
        });
      }
      await this.rescore(tx, a.id, q.questions);
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: userId,
          action: 'quiz.submitted',
          entityType: 'quiz',
          entityId: id,
          after: { attemptId: a.id },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.studentQuiz(userId, id);
  }
}
