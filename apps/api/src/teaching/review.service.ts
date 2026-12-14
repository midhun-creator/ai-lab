import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  type GradeSubmissionSchema,
  type LabCorrectionSchema,
  type LabVerifySchema,
  type ReturnSubmissionSchema,
  type ReviewLabDetail,
  type ReviewQueue,
  type ReviewStudent,
  type ReviewSubmissionDetail,
  type Tint,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { fileRef } from '../files/files.service.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Grade = z.output<typeof GradeSubmissionSchema>;
type Return = z.output<typeof ReturnSubmissionSchema>;
type Correction = z.output<typeof LabCorrectionSchema>;
type Verify = z.output<typeof LabVerifySchema>;

const courseRef = (c: { id: string; code: string; title: string; tint: string }) => ({
  id: c.id,
  code: c.code,
  title: c.title,
  tint: c.tint as Tint,
});

const studentRef = (u: {
  id: string;
  fullName: string;
  studentProfile: { registrationNo: string } | null;
}): ReviewStudent => ({
  id: u.id,
  fullName: u.fullName,
  registrationNo: u.studentProfile?.registrationNo ?? null,
});

const studentSelect = {
  select: { id: true, fullName: true, studentProfile: { select: { registrationNo: true } } },
} as const;
const courseSelect = { select: { id: true, code: true, title: true, tint: true } } as const;

/** Waiting for a grade, or graded and waiting to be released. */
const OPEN_SUBMISSION = ['SUBMITTED', 'GRADING', 'GRADED'] as const;
const GRADABLE = ['SUBMITTED', 'GRADING', 'GRADED', 'RELEASED'] as const;
const RETURNABLE = ['SUBMITTED', 'GRADING', 'GRADED'] as const;
const OPEN_LAB = ['SUBMITTED', 'IN_REVIEW'] as const;

const STALE = 'Someone else changed this just now. Reload and try again.';

/**
 * The teacher's review queue: grade, return and release assignment submissions, and review
 * lab code (request a correction or verify with marks). Every action is limited to courses the
 * caller is staff on. Assistants grade and review; releasing grades and verifying lab code is
 * for course teachers (docs/permissions.md).
 */
@Injectable()
export class ReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** courseId → whether the caller is the course teacher (not an assistant). */
  private async staffCourses(userId: string) {
    const rows = await this.prisma.courseStaff.findMany({
      where: { userId, course: { status: { not: 'ARCHIVED' } } },
      select: { courseId: true, role: true },
    });
    return new Map(rows.map((r) => [r.courseId, r.role === 'TEACHER']));
  }

  private async staffRole(userId: string, courseId: string) {
    const row = await this.prisma.courseStaff.findUnique({
      where: { courseId_userId: { courseId, userId } },
    });
    // Same answer as a missing row, so other courses' work isn't revealed.
    if (!row) throw AppError.notFound('Submission');
    return { isTeacher: row.role === 'TEACHER' };
  }

  async queue(userId: string): Promise<ReviewQueue> {
    const staff = await this.staffCourses(userId);
    const courseIds = [...staff.keys()];
    const [subs, labs] = await Promise.all([
      this.prisma.submission.findMany({
        where: {
          status: { in: [...OPEN_SUBMISSION] },
          currentVersionNo: { gt: 0 },
          assignment: { activity: { courseId: { in: courseIds } } },
        },
        include: {
          assignment: {
            select: {
              activityId: true,
              maxMarks: true,
              activity: { select: { title: true, course: courseSelect } },
            },
          },
          student: studentSelect,
          versions: { orderBy: { versionNo: 'desc' }, take: 1 },
          reviews: {
            where: { action: 'GRADE', releasedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { lastSubmittedAt: 'asc' },
      }),
      this.prisma.labSubmission.findMany({
        where: {
          status: { in: [...OPEN_LAB] },
          experiment: { activity: { courseId: { in: courseIds } } },
        },
        include: {
          experiment: {
            select: {
              activityId: true,
              number: true,
              maxMarks: true,
              activity: { select: { title: true, course: courseSelect } },
            },
          },
          student: studentSelect,
          versions: { orderBy: { versionNo: 'desc' }, take: 1 },
        },
      }),
    ]);

    const assignments = subs.map((s) => {
      const v = s.versions[0]!;
      const grade = s.status === 'GRADED' ? s.reviews[0] : undefined;
      return {
        kind: 'ASSIGNMENT' as const,
        id: s.id,
        assignment: {
          id: s.assignment.activityId,
          title: s.assignment.activity.title,
          maxMarks: s.assignment.maxMarks,
        },
        course: courseRef(s.assignment.activity.course),
        student: studentRef(s.student),
        status: s.status,
        versionNo: v.versionNo,
        submittedAt: v.submittedAt.toISOString(),
        late: v.late,
        hasFile: !!v.fileId,
        score: grade?.score != null ? Number(grade.score) : null,
      };
    });

    const toRelease = new Map<string, ReviewQueue['toRelease'][number]>();
    for (const a of assignments) {
      if (a.status !== 'GRADED' || !staff.get(a.course.id)) continue;
      const row = toRelease.get(a.assignment.id) ?? {
        assignmentId: a.assignment.id,
        title: a.assignment.title,
        course: a.course,
        count: 0,
      };
      row.count += 1;
      toRelease.set(a.assignment.id, row);
    }

    const lab = labs
      .filter((l) => l.versions[0])
      .map((l) => ({
        kind: 'LAB' as const,
        id: l.id,
        experiment: {
          id: l.experiment.activityId,
          number: l.experiment.number,
          title: l.experiment.activity.title,
          maxMarks: l.experiment.maxMarks,
        },
        course: courseRef(l.experiment.activity.course),
        student: studentRef(l.student),
        status: l.status,
        versionNo: l.versions[0]!.versionNo,
        submittedAt: l.versions[0]!.submittedAt.toISOString(),
      }))
      .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

    return {
      assignments,
      lab,
      toRelease: [...toRelease.values()],
      canRelease: [...staff.values()].some(Boolean),
    };
  }

  /* ───────────── Assignments ───────────── */

  private async loadSubmission(userId: string, id: string) {
    const sub = await this.prisma.submission.findUnique({
      where: { id },
      include: {
        assignment: {
          include: {
            questionFile: true,
            activity: { select: { id: true, title: true, course: courseSelect } },
          },
        },
        student: studentSelect,
        versions: { orderBy: { versionNo: 'asc' }, include: { file: true } },
        reviews: {
          orderBy: { createdAt: 'desc' },
          include: {
            reviewer: { select: { id: true, fullName: true } },
            version: { select: { versionNo: true } },
          },
        },
      },
    });
    if (!sub || sub.currentVersionNo === 0) throw AppError.notFound('Submission');
    const { isTeacher } = await this.staffRole(userId, sub.assignment.activity.course.id);
    return { sub, isTeacher };
  }

  async submission(userId: string, id: string): Promise<ReviewSubmissionDetail> {
    const { sub, isTeacher } = await this.loadSubmission(userId, id);
    const a = sub.assignment;
    return {
      id: sub.id,
      status: sub.status,
      assignment: {
        id: a.activityId,
        title: a.activity.title,
        instructions: a.instructions,
        questionFile: a.questionFile ? fileRef(a.questionFile) : null,
        maxMarks: a.maxMarks,
        maxAttempts: a.maxAttempts,
        dueAt: a.dueAt.toISOString(),
      },
      course: courseRef(a.activity.course),
      student: studentRef(sub.student),
      versions: sub.versions.map((v) => ({
        versionNo: v.versionNo,
        textBody: v.textBody,
        file: v.file ? fileRef(v.file) : null,
        submittedAt: v.submittedAt.toISOString(),
        late: v.late,
      })),
      reviews: sub.reviews.map((r) => ({
        id: r.id,
        action: r.action,
        score: r.score != null ? Number(r.score) : null,
        feedback: r.feedback,
        createdAt: r.createdAt.toISOString(),
        releasedAt: r.releasedAt?.toISOString() ?? null,
        reviewer: r.reviewer,
        versionNo: r.version.versionNo,
      })),
      canRelease: isTeacher,
    };
  }

  /** Grade the latest version. Hidden from the student until released. */
  async grade(p: Principal, id: string, body: Grade, meta: RequestMeta) {
    const { sub, isTeacher } = await this.loadSubmission(p.userId, id);
    if (body.release && !isTeacher) {
      throw AppError.forbidden('Only the course teacher can release grades.');
    }
    if (!(GRADABLE as readonly string[]).includes(sub.status)) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        'This submission was returned to the student, so there is nothing to grade yet.',
      );
    }
    if (body.score > sub.assignment.maxMarks) {
      throw AppError.validation([
        {
          path: 'score',
          code: 'too_big',
          message: `The most this assignment allows is ${sub.assignment.maxMarks}.`,
        },
      ]);
    }
    const latest = sub.versions.at(-1)!;
    const now = new Date();
    const status = body.release ? 'RELEASED' : 'GRADED';
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.submission.updateMany({
        where: { id, status: sub.status, currentVersionNo: sub.currentVersionNo },
        data: { status },
      });
      if (moved.count === 0) throw new AppError(ErrorCode.CONFLICT, STALE);
      await tx.submissionReview.create({
        data: {
          submissionId: id,
          versionId: latest.id,
          reviewerId: p.userId,
          action: 'GRADE',
          score: body.score,
          feedback: body.feedback,
          releasedAt: body.release ? now : null,
        },
      });
      if (body.release) await this.notifyReleased(tx, [sub]);
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: body.release ? 'submission.graded_released' : 'submission.graded',
          entityType: 'submission',
          entityId: id,
          before: { status: sub.status },
          after: { status, score: body.score, versionNo: latest.versionNo },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { status };
  }

  /** Send it back with a reason; the student may submit again even without attempts left. */
  async returnToStudent(p: Principal, id: string, body: Return, meta: RequestMeta) {
    const { sub } = await this.loadSubmission(p.userId, id);
    if (!(RETURNABLE as readonly string[]).includes(sub.status)) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        sub.status === 'RELEASED'
          ? 'The grade is already released. Change the grade instead.'
          : 'This submission is already with the student.',
      );
    }
    const latest = sub.versions.at(-1)!;
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.submission.updateMany({
        where: { id, status: sub.status, currentVersionNo: sub.currentVersionNo },
        data: { status: 'RETURNED' },
      });
      if (moved.count === 0) throw new AppError(ErrorCode.CONFLICT, STALE);
      await tx.submissionReview.create({
        data: {
          submissionId: id,
          versionId: latest.id,
          reviewerId: p.userId,
          action: 'RETURN',
          feedback: body.feedback,
          // The reason is meant for the student at once.
          releasedAt: new Date(),
        },
      });
      await tx.notification.create({
        data: {
          userId: sub.studentId,
          type: 'feedback',
          title: `Returned for changes: ${sub.assignment.activity.title}`,
          body: body.feedback.slice(0, 140),
          link: `/assignments/${sub.assignment.activityId}`,
        },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'submission.returned',
          entityType: 'submission',
          entityId: id,
          before: { status: sub.status },
          after: { status: 'RETURNED', versionNo: latest.versionNo },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { status: 'RETURNED' as const };
  }

  /** Release graded work to the students. Skips anything not GRADED or not the caller's. */
  async release(p: Principal, submissionIds: string[], meta: RequestMeta) {
    const staff = await this.staffCourses(p.userId);
    const teaching = [...staff].filter(([, isTeacher]) => isTeacher).map(([id]) => id);
    const subs = await this.prisma.submission.findMany({
      where: {
        id: { in: submissionIds },
        status: 'GRADED',
        assignment: { activity: { courseId: { in: teaching } } },
      },
      include: {
        assignment: { select: { activityId: true, activity: { select: { title: true } } } },
        reviews: {
          where: { action: 'GRADE', releasedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (subs.length === 0) {
      if (teaching.length === 0)
        throw AppError.forbidden('Only course teachers can release grades.');
      return { released: 0 };
    }
    const now = new Date();
    const released = await this.prisma.$transaction(async (tx) => {
      const done: typeof subs = [];
      for (const s of subs) {
        const grade = s.reviews[0];
        if (!grade) continue;
        const moved = await tx.submission.updateMany({
          where: { id: s.id, status: 'GRADED' },
          data: { status: 'RELEASED' },
        });
        if (moved.count === 0) continue;
        await tx.submissionReview.update({ where: { id: grade.id }, data: { releasedAt: now } });
        done.push(s);
      }
      await this.notifyReleased(tx, done);
      if (done.length) {
        await this.audit.record(
          {
            institutionId: p.institutionId,
            actorId: p.userId,
            action: 'grades.released',
            entityType: 'submission',
            after: { submissionIds: done.map((s) => s.id) },
            ip: meta.ip,
            traceId: meta.traceId,
          },
          tx,
        );
      }
      return done.length;
    });
    return { released };
  }

  private async notifyReleased(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    subs: { studentId: string; assignment: { activityId: string; activity: { title: string } } }[],
  ) {
    if (!subs.length) return;
    await tx.notification.createMany({
      data: subs.map((s) => ({
        userId: s.studentId,
        type: 'marks',
        title: `Marks released: ${s.assignment.activity.title}`,
        body: 'Your grade and feedback are ready.',
        link: `/assignments/${s.assignment.activityId}`,
      })),
    });
  }

  /* ───────────── Lab code ───────────── */

  private async loadLab(userId: string, id: string) {
    const lab = await this.prisma.labSubmission.findUnique({
      where: { id },
      include: {
        experiment: {
          include: {
            activity: { select: { id: true, title: true, course: courseSelect } },
          },
        },
        student: studentSelect,
        versions: { orderBy: { versionNo: 'asc' } },
        reviews: {
          orderBy: { createdAt: 'desc' },
          include: {
            reviewer: { select: { id: true, fullName: true } },
            version: { select: { versionNo: true } },
          },
        },
      },
    });
    if (!lab || lab.versions.length === 0) throw AppError.notFound('Submission');
    const { isTeacher } = await this.staffRole(userId, lab.experiment.activity.course.id);
    return { lab, isTeacher };
  }

  async lab(userId: string, id: string): Promise<ReviewLabDetail> {
    const { lab, isTeacher } = await this.loadLab(userId, id);
    const e = lab.experiment;
    const work = await this.prisma.codeWork.findUnique({
      where: { experimentId_studentId: { experimentId: e.activityId, studentId: lab.studentId } },
      select: { lastResults: true },
    });
    return {
      id: lab.id,
      status: lab.status,
      experiment: {
        id: e.activityId,
        number: e.number,
        title: e.activity.title,
        aim: e.aim,
        expectedOutput: e.expectedOutput,
        language: e.language,
        maxMarks: e.maxMarks,
      },
      course: courseRef(e.activity.course),
      student: studentRef(lab.student),
      marks: lab.marks,
      verifiedAt: lab.verifiedAt?.toISOString() ?? null,
      versions: lab.versions.map((v) => ({
        versionNo: v.versionNo,
        code: v.code,
        submittedAt: v.submittedAt.toISOString(),
      })),
      reviews: lab.reviews.map((r) => ({
        id: r.id,
        decision: r.decision,
        comment: r.comment,
        marks: r.marks,
        createdAt: r.createdAt.toISOString(),
        reviewer: r.reviewer,
        versionNo: r.version.versionNo,
      })),
      lastRun: Array.isArray(work?.lastResults)
        ? (work.lastResults as { position: number; passed: boolean; hidden: boolean }[])
        : null,
      canVerify: isTeacher,
    };
  }

  private assertOpen(status: string) {
    if (!(OPEN_LAB as readonly string[]).includes(status)) {
      throw new AppError(
        ErrorCode.INVALID_STATE_TRANSITION,
        status === 'VERIFIED'
          ? 'This code is already verified.'
          : 'This code is back with the student for a correction.',
      );
    }
  }

  async requestCorrection(p: Principal, id: string, body: Correction, meta: RequestMeta) {
    const { lab } = await this.loadLab(p.userId, id);
    this.assertOpen(lab.status);
    const latest = lab.versions.at(-1)!;
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.labSubmission.updateMany({
        where: { id, status: lab.status, currentVersionNo: lab.currentVersionNo },
        data: { status: 'CORRECTION_REQUESTED' },
      });
      if (moved.count === 0) throw new AppError(ErrorCode.CONFLICT, STALE);
      await tx.labReview.create({
        data: {
          labSubmissionId: id,
          versionId: latest.id,
          reviewerId: p.userId,
          decision: 'CORRECTION',
          comment: body.comment,
        },
      });
      await tx.notification.create({
        data: {
          userId: lab.studentId,
          type: 'correction',
          title: `Correction needed: ${lab.experiment.activity.title}`,
          body: body.comment.slice(0, 140),
          link: `/courses/${lab.experiment.activity.course.id}/experiments/${lab.experimentId}`,
        },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'labwork.correction_requested',
          entityType: 'lab_submission',
          entityId: id,
          before: { status: lab.status },
          after: { status: 'CORRECTION_REQUESTED', versionNo: latest.versionNo },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { status: 'CORRECTION_REQUESTED' as const };
  }

  async verify(p: Principal, id: string, body: Verify, meta: RequestMeta) {
    const { lab, isTeacher } = await this.loadLab(p.userId, id);
    if (!isTeacher) throw AppError.forbidden('Only the course teacher can verify lab code.');
    this.assertOpen(lab.status);
    if (body.marks > lab.experiment.maxMarks) {
      throw AppError.validation([
        {
          path: 'marks',
          code: 'too_big',
          message: `The most this experiment allows is ${lab.experiment.maxMarks}.`,
        },
      ]);
    }
    const latest = lab.versions.at(-1)!;
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.labSubmission.updateMany({
        where: { id, status: lab.status, currentVersionNo: lab.currentVersionNo },
        data: { status: 'VERIFIED', marks: body.marks, verifiedAt: now },
      });
      if (moved.count === 0) throw new AppError(ErrorCode.CONFLICT, STALE);
      await tx.labReview.create({
        data: {
          labSubmissionId: id,
          versionId: latest.id,
          reviewerId: p.userId,
          decision: 'VERIFY',
          comment: body.comment,
          marks: body.marks,
        },
      });
      await tx.notification.create({
        data: {
          userId: lab.studentId,
          type: 'verified',
          title: `Verified: ${lab.experiment.activity.title}`,
          body: `${body.marks} / ${lab.experiment.maxMarks} marks`,
          link: `/courses/${lab.experiment.activity.course.id}/experiments/${lab.experimentId}`,
        },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'labwork.verified',
          entityType: 'lab_submission',
          entityId: id,
          before: { status: lab.status },
          after: { status: 'VERIFIED', marks: body.marks, versionNo: latest.versionNo },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { status: 'VERIFIED' as const };
  }
}
