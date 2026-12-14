import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  autoMark,
  COUNTED_EVENTS,
  ErrorCode,
  type ExamAttemptView,
  type ExamEventReportSchema,
  type ExamEventType,
  type ExamPulse,
  FOCUS_LOSS_MIN_SECONDS,
  type SaveExamAnswerRequest,
  type StudentExamItem,
  type StudentExamLobby,
  type StudentExamResult,
  type StudentExamState,
  type SubmitReason,
} from '@ailab/contracts';
import { randomBytes } from 'node:crypto';
import type { z } from 'zod';
import { AppError } from '../common/app-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import {
  answerMarks,
  asKey,
  asResponse,
  courseRef,
  GRACE_MS,
  num,
  OFFLINE_MS,
  ONLINE_MS,
  responseFits,
  shuffled,
  totalOf,
} from './exam-common.js';

type Report = z.output<typeof ExamEventReportSchema>;

/** Counted reports closer together than this are one incident (a tab switch also blurs the window). */
const SAME_INCIDENT_MS = 1500;
const SWEEP_MS = 20_000;

const newSessionKey = () => randomBytes(24).toString('base64url');

/**
 * Taking an exam. The browser is never trusted with time or marks: every save and report is
 * checked against the attempt's deadline and its one live tab (session key), events are
 * stamped with the server's clock, and what counts toward the violation limit is decided
 * here. Expired attempts are closed by a sweep, so an exam ends on time even if the student's
 * browser is gone.
 */
@Injectable()
export class ExamTakingService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ExamTakingService.name);
  private sweep: NodeJS.Timeout | undefined;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.sweep = setInterval(() => {
      this.closeExpired().catch((err: unknown) =>
        this.log.warn(`exam sweep failed: ${String(err)}`),
      );
    }, SWEEP_MS);
    this.sweep.unref();
  }
  onModuleDestroy() {
    clearInterval(this.sweep);
  }

  /* ───────────── Closing ───────────── */

  /** Submit one attempt (idempotent: only an attempt still in progress changes). */
  async finish(tx: Tx, attemptId: string, reason: SubmitReason, at = new Date()) {
    const answers = await tx.examAnswer.findMany({ where: { attemptId } });
    const score = answers.reduce((t, a) => t + (answerMarks(a) ?? 0), 0);
    const done = await tx.examAttempt.updateMany({
      where: { id: attemptId, status: 'IN_PROGRESS' },
      data: { status: 'SUBMITTED', submittedAt: at, submitReason: reason, score },
    });
    if (done.count)
      await tx.examEvent.create({
        data: { attemptId, type: 'submitted', detail: { reason } },
      });
    return done.count > 0;
  }

  /** Close every attempt (optionally of one exam or student) past its deadline. */
  async closeExpired(where: Prisma.ExamAttemptWhereInput = {}) {
    const expired = await this.prisma.examAttempt.findMany({
      where: {
        ...where,
        status: 'IN_PROGRESS',
        deadlineAt: { lt: new Date(Date.now() - GRACE_MS) },
      },
      select: { id: true, deadlineAt: true },
      take: 500,
    });
    for (const a of expired)
      await this.prisma.$transaction((tx) => this.finish(tx, a.id, 'TIME', a.deadlineAt));
    return expired.length;
  }

  /* ───────────── Listing ───────────── */

  private stateOf(
    e: { status: string; opensAt: Date; closesAt: Date },
    attempt: { status: string } | undefined,
    now = Date.now(),
  ): StudentExamState {
    if (attempt?.status === 'IN_PROGRESS') return 'in_progress';
    if (attempt) return e.status === 'RESULTS_RELEASED' ? 'released' : 'submitted';
    if (now < e.opensAt.getTime()) return 'upcoming';
    if (now < e.closesAt.getTime()) return 'open';
    return 'missed';
  }

  async list(userId: string, courseId?: string): Promise<StudentExamItem[]> {
    await this.closeExpired({ studentId: userId });
    const exams = await this.prisma.exam.findMany({
      where: {
        status: { not: 'DRAFT' },
        ...(courseId ? { courseId } : {}),
        course: {
          status: 'PUBLISHED',
          enrolments: { some: { userId, status: 'ACTIVE' } },
        },
      },
      orderBy: { opensAt: 'asc' },
      include: {
        course: true,
        questions: { select: { marks: true } },
        attempts: { where: { studentId: userId }, select: { status: true, score: true } },
      },
    });
    return exams.map((e) => this.item(e, e.attempts[0]));
  }

  private item(
    e: Prisma.ExamGetPayload<{ include: { course: true; questions: { select: { marks: true } } } }>,
    a: { status: string; score: Prisma.Decimal | null } | undefined,
  ): StudentExamItem {
    const state = this.stateOf(e, a);
    return {
      id: e.id,
      title: e.title,
      course: courseRef(e.course),
      opensAt: e.opensAt.toISOString(),
      closesAt: e.closesAt.toISOString(),
      durationMinutes: e.durationMinutes,
      totalMarks: totalOf(e.questions),
      questionCount: e.questions.length,
      state,
      score: state === 'released' ? num(a?.score ?? null) : null,
    };
  }

  private async examFor(userId: string, examId: string) {
    const e = await this.prisma.exam.findFirst({
      where: {
        id: examId,
        status: { not: 'DRAFT' },
        course: { status: 'PUBLISHED', enrolments: { some: { userId, status: 'ACTIVE' } } },
      },
      include: {
        course: true,
        questions: { orderBy: { position: 'asc' } },
        attempts: { where: { studentId: userId } },
      },
    });
    if (!e) throw AppError.notFound('Exam');
    return e;
  }

  async lobby(userId: string, examId: string): Promise<StudentExamLobby> {
    await this.closeExpired({ studentId: userId, examId });
    const e = await this.examFor(userId, examId);
    return {
      ...this.item(e, e.attempts[0]),
      instructions: e.instructions,
      maxViolations: e.maxViolations,
      violationAction: e.violationAction,
      serverNow: new Date().toISOString(),
    };
  }

  /* ───────────── Starting and resuming ───────────── */

  /**
   * Start the exam, or come back to it. Each call hands out a fresh session key, so the newest
   * tab wins and any other tab locks. Taking over from a tab that is still checking in counts
   * as a violation; coming back after a crash or a closed laptop does not.
   */
  async start(userId: string, examId: string, resumeKey?: string): Promise<ExamAttemptView> {
    await this.closeExpired({ studentId: userId, examId });
    const e = await this.examFor(userId, examId);
    const now = new Date();
    const existing = e.attempts[0];
    let attemptId: string;

    if (existing?.status === 'SUBMITTED')
      throw AppError.invalidTransition('submitted', 'start the exam again');

    if (existing) {
      attemptId = existing.id;
      // A reload of the same tab brings its own key back: that is coming back, not a second tab.
      const live =
        now.getTime() - existing.lastSeenAt.getTime() < ONLINE_MS &&
        resumeKey !== existing.sessionKey;
      await this.prisma.$transaction(async (tx) => {
        await tx.examAttempt.update({
          where: { id: existing.id },
          data: { sessionKey: newSessionKey(), lastSeenAt: now },
        });
        const counted = await this.record(tx, existing.id, [
          { type: live ? 'second_session' : 'resumed', clientAt: null, detail: {} },
        ]);
        if (
          counted &&
          e.violationAction === 'AUTO_SUBMIT' &&
          existing.violationCount + counted >= e.maxViolations
        )
          await this.finish(tx, existing.id, 'VIOLATIONS', now);
      });
    } else {
      if (now < e.opensAt)
        throw new AppError(ErrorCode.PRECONDITION_FAILED, "This exam hasn't opened yet.");
      if (now >= e.closesAt) throw new AppError(ErrorCode.DEADLINE_PASSED, 'This exam has closed.');
      if (!e.questions.length) throw AppError.notFound('Exam');
      const deadline = new Date(
        Math.min(now.getTime() + e.durationMinutes * 60_000, e.closesAt.getTime()),
      );
      const order = (e.shuffleQuestions ? shuffled(e.questions) : e.questions).map((q) => q.id);
      const optionOrder = Object.fromEntries(
        e.questions
          .filter((q) => (q.options as string[]).length > 1)
          .map((q) => {
            const idx = (q.options as string[]).map((_, i) => i);
            return [q.id, e.shuffleOptions ? shuffled(idx) : idx];
          }),
      );
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          const a = await tx.examAttempt.create({
            data: {
              examId,
              studentId: userId,
              deadlineAt: deadline,
              sessionKey: newSessionKey(),
              questionOrder: order,
              optionOrder,
            },
          });
          await tx.examEvent.create({ data: { attemptId: a.id, type: 'started' } });
          return a;
        });
        attemptId = created.id;
      } catch (err) {
        // Two tabs pressed Start together: the second resumes the first's attempt.
        if ((err as { code?: string }).code === 'P2002')
          return this.start(userId, examId, resumeKey);
        throw err;
      }
    }
    return this.view(userId, attemptId);
  }

  private async view(userId: string, attemptId: string): Promise<ExamAttemptView> {
    const a = await this.prisma.examAttempt.findFirst({
      where: { id: attemptId, studentId: userId },
      include: {
        answers: true,
        exam: { include: { course: true, questions: true } },
      },
    });
    if (!a) throw AppError.notFound('Attempt');
    const byId = new Map(a.exam.questions.map((q) => [q.id, q]));
    const optionOrder = a.optionOrder as Record<string, number[]>;
    const questions = (a.questionOrder as string[]).flatMap((id, i) => {
      const q = byId.get(id);
      if (!q) return [];
      const opts = q.options as string[];
      const order = optionOrder[id] ?? opts.map((_, k) => k);
      return [
        {
          id,
          number: i + 1,
          type: q.type,
          prompt: q.prompt,
          options: order.map((index) => ({ index, text: opts[index] ?? '' })),
          marks: Number(q.marks),
          language: q.language,
        },
      ];
    });
    return {
      attemptId: a.id,
      examId: a.examId,
      title: a.exam.title,
      course: courseRef(a.exam.course),
      sessionKey: a.sessionKey,
      status: a.status,
      serverNow: new Date().toISOString(),
      deadlineAt: a.deadlineAt.toISOString(),
      totalMarks: totalOf(a.exam.questions),
      maxViolations: a.exam.maxViolations,
      violationAction: a.exam.violationAction,
      violationCount: a.violationCount,
      questions,
      answers: Object.fromEntries(
        a.answers.flatMap((x) => {
          const r = asResponse(x.response);
          return r ? [[x.questionId, r]] : [];
        }),
      ),
    };
  }

  /** The caller's live attempt, after checking time and tab. */
  private async live(userId: string, attemptId: string, sessionKey: string) {
    const a = await this.prisma.examAttempt.findFirst({
      where: { id: attemptId, studentId: userId },
      include: { exam: true },
    });
    if (!a) throw AppError.notFound('Attempt');
    if (a.status === 'IN_PROGRESS' && Date.now() > a.deadlineAt.getTime() + GRACE_MS) {
      await this.prisma.$transaction((tx) => this.finish(tx, a.id, 'TIME', a.deadlineAt));
      throw new AppError(ErrorCode.DEADLINE_PASSED, 'Time is up. Your answers were submitted.');
    }
    if (a.status !== 'IN_PROGRESS')
      throw new AppError(ErrorCode.DEADLINE_PASSED, 'This exam has been submitted.');
    if (a.sessionKey !== sessionKey)
      throw new AppError(ErrorCode.CONFLICT, 'This exam was opened in another tab or device.');
    return a;
  }

  /* ───────────── Answers ───────────── */

  async save(userId: string, attemptId: string, questionId: string, body: SaveExamAnswerRequest) {
    const a = await this.live(userId, attemptId, body.sessionKey);
    const q = await this.prisma.examQuestion.findFirst({
      where: { id: questionId, examId: a.examId },
    });
    if (!q) throw AppError.notFound('Question');
    const r = body.response;
    if (r && !responseFits(q.type, r, (q.options as string[]).length))
      throw AppError.validation([
        { path: 'response', code: 'invalid', message: "That answer doesn't fit this question." },
      ]);
    const now = new Date();
    const autoMarks = r ? autoMark(q.type, asKey(q.answer), r, Number(q.marks)) : null;
    const response = (r ?? {}) as Prisma.InputJsonValue;
    await this.prisma.$transaction([
      this.prisma.examAnswer.upsert({
        where: { attemptId_questionId: { attemptId, questionId } },
        create: { attemptId, questionId, response, autoMarks, savedAt: now },
        update: { response, autoMarks, savedAt: now },
      }),
      this.prisma.examAttempt.update({ where: { id: attemptId }, data: { lastSeenAt: now } }),
    ]);
    return { savedAt: now.toISOString() };
  }

  /* ───────────── Proctoring ───────────── */

  private async record(
    tx: Tx,
    attemptId: string,
    events: { type: ExamEventType; clientAt: Date | null; detail: Record<string, unknown> }[],
  ) {
    // One report holds one return to the page: a tab switch also blurs the window, so close
    // counted reports inside it are one incident. Separate reports are separate incidents.
    let lastAt = -Infinity;
    let counted = 0;
    const now = Date.now();
    const sorted = [...events].sort(
      (x, y) => (x.clientAt?.getTime() ?? now) - (y.clientAt?.getTime() ?? now),
    );
    for (const ev of sorted) {
      const t = ev.clientAt?.getTime() ?? now;
      let counts = COUNTED_EVENTS.has(ev.type);
      if (ev.type === 'focus_lost')
        counts &&= Number(ev.detail.seconds ?? 0) >= FOCUS_LOSS_MIN_SECONDS;
      if (counts && t - lastAt < SAME_INCIDENT_MS) counts = false;
      if (counts) {
        lastAt = t;
        counted++;
      }
      await tx.examEvent.create({
        data: {
          attemptId,
          type: ev.type,
          counted: counts,
          clientAt: ev.clientAt,
          detail: ev.detail as Prisma.InputJsonValue,
        },
      });
    }
    if (counted)
      await tx.examAttempt.update({
        where: { id: attemptId },
        data: { violationCount: { increment: counted } },
      });
    return counted;
  }

  /**
   * The page's check-in: the events it saw since the last one (possibly none). Returns the
   * clock and the violation count; at the limit, the attempt is submitted when the teacher
   * chose that.
   */
  async report(userId: string, attemptId: string, body: Report): Promise<ExamPulse> {
    const a = await this.live(userId, attemptId, body.sessionKey);
    const now = new Date();
    // Client times are only for ordering; never trust them beyond the attempt's own span.
    const clamp = (iso: string) => {
      const t = Date.parse(iso);
      return new Date(Math.min(Math.max(t, a.startedAt.getTime()), now.getTime()));
    };
    const events = body.events.map((e) => ({
      type: e.type as ExamEventType,
      clientAt: clamp(e.clientAt),
      detail: e.detail,
    }));
    const gap = now.getTime() - a.lastSeenAt.getTime();
    if (gap > OFFLINE_MS)
      events.unshift({
        type: 'offline',
        clientAt: a.lastSeenAt,
        detail: { seconds: Math.round(gap / 1000) },
      });

    const result = await this.prisma.$transaction(async (tx) => {
      const counted = await this.record(tx, attemptId, events);
      const fresh = await tx.examAttempt.update({
        where: { id: attemptId },
        data: { lastSeenAt: now },
      });
      let submitted = false;
      if (
        counted &&
        a.exam.violationAction === 'AUTO_SUBMIT' &&
        fresh.violationCount >= a.exam.maxViolations
      )
        submitted = await this.finish(tx, attemptId, 'VIOLATIONS', now);
      return { counted, violationCount: fresh.violationCount, submitted };
    });

    return {
      serverNow: now.toISOString(),
      deadlineAt: a.deadlineAt.toISOString(),
      status: result.submitted ? 'SUBMITTED' : 'IN_PROGRESS',
      submitReason: result.submitted ? 'VIOLATIONS' : null,
      violationCount: result.violationCount,
      maxViolations: a.exam.maxViolations,
      counted: result.counted,
    };
  }

  async submit(userId: string, attemptId: string, sessionKey: string) {
    await this.live(userId, attemptId, sessionKey);
    await this.prisma.$transaction((tx) => this.finish(tx, attemptId, 'STUDENT'));
    return { submittedAt: new Date().toISOString() };
  }

  /* ───────────── Results ───────────── */

  async result(userId: string, examId: string): Promise<StudentExamResult> {
    const e = await this.examFor(userId, examId);
    const a = e.attempts[0];
    if (e.status !== 'RESULTS_RELEASED' || !a || a.status !== 'SUBMITTED')
      throw AppError.notFound('Result');
    const answers = new Map(
      (await this.prisma.examAnswer.findMany({ where: { attemptId: a.id } })).map((x) => [
        x.questionId,
        x,
      ]),
    );
    return {
      examId: e.id,
      title: e.title,
      course: courseRef(e.course),
      score: num(a.score) ?? 0,
      totalMarks: totalOf(e.questions),
      submittedAt: a.submittedAt?.toISOString() ?? null,
      submitReason: a.submitReason,
      questions: e.questions.map((q, i) => {
        const x = answers.get(q.id);
        return {
          number: i + 1,
          type: q.type,
          prompt: q.prompt,
          options: q.options as string[],
          marks: Number(q.marks),
          response: asResponse(x?.response),
          awarded: x ? (answerMarks(x) ?? 0) : 0,
          feedback: x?.feedback ?? null,
          answer: q.type === 'SHORT' || q.type === 'CODE' ? null : asKey(q.answer),
        };
      }),
    };
  }
}
