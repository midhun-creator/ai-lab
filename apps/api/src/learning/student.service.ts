import { Injectable } from '@nestjs/common';
import {
  type AnnouncementItem,
  type AssignmentDetail,
  type AssignmentItem,
  type AttendanceSummary,
  type CalendarEvent,
  type CourseDetail,
  type CourseSummary,
  type DueItem,
  ErrorCode,
  type ExperimentDetail,
  type FeedbackItem,
  type LabItem,
  type NotificationList,
  type PerformanceResponse,
  type QuestionPaperDetail,
  type QuestionPaperItem,
  type ResourceDetail,
  type TodayResponse,
  type TutorResponse,
} from '@ailab/contracts';
import { fileRef } from '../files/files.service.js';
import { AppError } from '../common/app-error.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StorageService } from '../storage/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ASSIGNMENT_LABEL,
  courseRef,
  type LoadedActivity,
  type LoadedCourse,
  LAB_LABEL,
  type StudentContext,
  StudentContextLoader,
} from './student-context.js';

const DAY = 864e5;
/** The student may change and submit code only before it goes to the teacher, or after a correction. */
const EDITABLE_LAB = new Set(['NOT_STARTED', 'CORRECTION_REQUESTED']);

function paperItem(p: {
  id: string;
  title: string;
  kind: QuestionPaperItem['kind'];
  heldOn: Date;
  durationMinutes: number;
  maxMarks: number;
  fileUrl: string | null;
  fileId: string | null;
}): QuestionPaperItem {
  return {
    id: p.id,
    title: p.title,
    kind: p.kind,
    heldOn: p.heldOn.toISOString().slice(0, 10),
    durationMinutes: p.durationMinutes,
    maxMarks: p.maxMarks,
    hasFile: !!p.fileUrl || !!p.fileId,
  };
}

@Injectable()
export class StudentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ctx: StudentContextLoader,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
  ) {}

  private async threshold(institutionId: string) {
    return (await this.settings.get(institutionId)).academic.attendanceThreshold;
  }

  /* ───────────── Courses ───────────── */

  private summary(c: StudentContext, course: LoadedCourse): CourseSummary {
    const visible = course.sections.flatMap((s) => s.activities.filter((a) => c.visible(a)));
    const next = c.sessions.find((s) => s.courseId === course.id && s.startsAt > c.now);
    const due = visible.filter((a) => {
      if (c.moduleState(a.id).state !== 'OPEN') return false;
      if (a.assignment)
        return ['TODO', 'DRAFT', 'RETURNED'].includes(c.assignmentState(a.assignment));
      if (a.experiment) return !c.isDone(a);
      return false;
    }).length;
    return {
      ...courseRef(course),
      description: course.description,
      credits: course.credits,
      teachers: c.teachers(course),
      progress: c.courseProgress(course),
      moduleCount: course.sections.length,
      activityCount: visible.length,
      attendancePct: c.attendance(course.id).pct,
      nextSession: next ? c.sessionItem(next) : null,
      dueCount: due,
    };
  }

  async courses(userId: string): Promise<CourseSummary[]> {
    const c = await this.ctx.load(userId);
    return c.courses.map((course) => this.summary(c, course));
  }

  private async announcements(courseIds: string[], take: number): Promise<AnnouncementItem[]> {
    const rows = await this.prisma.announcement.findMany({
      where: { courseId: { in: courseIds }, publishedAt: { lte: new Date() } },
      orderBy: { publishedAt: 'desc' },
      take,
      include: { author: { select: { id: true, fullName: true } }, course: true },
    });
    return rows.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      publishedAt: a.publishedAt.toISOString(),
      editedAt: a.editedAt?.toISOString() ?? null,
      author: a.author,
      course: courseRef(a.course),
    }));
  }

  async course(userId: string, courseId: string): Promise<CourseDetail> {
    const c = await this.ctx.load(userId);
    const course = c.course(courseId);
    return {
      ...this.summary(c, course),
      department: course.department.name,
      semester: course.semester.label,
      modules: c.modules(course),
      announcements: await this.announcements([course.id], 10),
      paperCount: await this.prisma.questionPaper.count({
        where: { courseId: course.id, status: 'PUBLISHED' },
      }),
    };
  }

  /* ───────────── Question papers ───────────── */

  private publishedPapers(courseId: string) {
    return this.prisma.questionPaper.findMany({
      where: { courseId, status: 'PUBLISHED' },
      orderBy: [{ heldOn: 'desc' }, { title: 'asc' }],
    });
  }

  async papers(userId: string, courseId: string): Promise<QuestionPaperItem[]> {
    await this.settings.assertStudentFeature(
      await this.settings.institutionOf(userId),
      'questionPapers',
    );
    const c = await this.ctx.load(userId);
    const course = c.course(courseId);
    return (await this.publishedPapers(course.id)).map(paperItem);
  }

  async paper(userId: string, id: string): Promise<QuestionPaperDetail> {
    await this.settings.assertStudentFeature(
      await this.settings.institutionOf(userId),
      'questionPapers',
    );
    const c = await this.ctx.load(userId);
    const p = await this.prisma.questionPaper.findFirst({
      where: { id, status: 'PUBLISHED' },
      include: { file: true },
    });
    if (!p) throw AppError.notFound('Question paper');
    // Same 404 for a paper in a course the student isn't enrolled in: nothing leaks.
    const course = c.course(p.courseId);
    const others = (await this.publishedPapers(course.id)).filter((x) => x.id !== p.id);
    return {
      ...paperItem(p),
      body: p.body,
      fileUrl: p.fileUrl,
      file: p.file ? fileRef(p.file) : null,
      course: courseRef(course),
      others: others.map(paperItem),
    };
  }

  /* ───────────── Resources ───────────── */

  private nextIn(
    c: StudentContext,
    section: LoadedCourse['sections'][number],
    activity: LoadedActivity,
  ) {
    const list = section.activities.filter((a) => c.visible(a));
    const n = list[list.findIndex((a) => a.id === activity.id) + 1];
    return n ? { id: n.id, kind: n.type, title: n.title } : null;
  }

  async resource(userId: string, id: string): Promise<ResourceDetail> {
    const c = await this.ctx.load(userId);
    const { course, section, activity } = c.activity(id, 'RESOURCE');
    const r = await this.prisma.resource.findUniqueOrThrow({
      where: { activityId: id },
      include: { file: true },
    });
    return {
      id,
      title: activity.title,
      kind: r.kind,
      body: r.body,
      url: r.url,
      file: r.file ? fileRef(r.file) : null,
      minutes: r.minutes,
      completed: c.isDone(activity),
      course: courseRef(course),
      module: { id: section.id, title: section.title },
      next: this.nextIn(c, section, activity),
    };
  }

  async complete(userId: string, id: string) {
    const c = await this.ctx.load(userId);
    c.activity(id, 'RESOURCE');
    await this.prisma.activityCompletion.upsert({
      where: { activityId_userId: { activityId: id, userId } },
      update: {},
      create: { activityId: id, userId },
    });
  }

  /* ───────────── Lab ───────────── */

  async labs(userId: string): Promise<LabItem[]> {
    const c = await this.ctx.load(userId);
    return c
      .allActivities()
      .filter((x) => x.activity.experiment)
      .map(({ course, activity }) => {
        const lab = c.labSubmission(activity.id);
        return {
          id: activity.id,
          number: activity.experiment!.number,
          title: activity.title,
          dueAt: activity.experiment!.dueAt.toISOString(),
          maxMarks: activity.experiment!.maxMarks,
          course: courseRef(course),
          codeStatus: c.codeWork(activity.id)?.status ?? 'NOT_STARTED',
          status: lab?.status ?? 'NOT_STARTED',
          marks: lab?.marks ?? null,
          locked: c.moduleState(activity.id).state !== 'OPEN',
        };
      })
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  async experiment(userId: string, id: string): Promise<ExperimentDetail> {
    const c = await this.ctx.load(userId);
    const { course, section, activity } = c.activity(id, 'EXPERIMENT');
    const exp = await this.prisma.experiment.findUniqueOrThrow({
      where: { activityId: id },
      include: { testCases: { orderBy: { position: 'asc' } } },
    });
    const code = c.codeWork(id);
    const lab = c.labSubmission(id);
    const versions = lab
      ? await this.prisma.labSubmissionVersion.findMany({
          where: { labSubmissionId: lab.id },
          orderBy: { versionNo: 'asc' },
          select: { versionNo: true, submittedAt: true, code: true },
        })
      : [];
    const status = lab?.status ?? 'NOT_STARTED';
    return {
      id,
      number: exp.number,
      title: activity.title,
      aim: exp.aim,
      theory: exp.theory,
      algorithm: exp.algorithm,
      expectedOutput: exp.expectedOutput,
      language: exp.language,
      dueAt: exp.dueAt.toISOString(),
      maxMarks: exp.maxMarks,
      course: courseRef(course),
      module: { id: section.id, title: section.title },
      // Hidden test cases never leave the server.
      tests: exp.testCases
        .filter((t) => !t.hidden)
        .map((t) => ({ position: t.position, input: t.input, expectedOutput: t.expectedOutput })),
      hiddenTestCount: exp.testCases.filter((t) => t.hidden).length,
      code: {
        status: code?.status ?? 'NOT_STARTED',
        code: code?.code ?? exp.starterCode,
        submittedAt: code?.submittedAt?.toISOString() ?? null,
        updatedAt: code?.updatedAt.toISOString() ?? null,
      },
      review: {
        status,
        editable: EDITABLE_LAB.has(status),
        versionNo: lab?.currentVersionNo ?? 0,
        marks: lab?.marks ?? null,
        verifiedAt: lab?.verifiedAt?.toISOString() ?? null,
        versions: versions.map((v) => ({
          versionNo: v.versionNo,
          submittedAt: v.submittedAt.toISOString(),
          code: v.code,
        })),
        reviews: (lab?.reviews ?? []).map((r) => ({
          id: r.id,
          decision: r.decision,
          comment: r.comment,
          marks: r.marks,
          createdAt: r.createdAt.toISOString(),
          reviewer: r.reviewer,
          versionNo: r.version.versionNo,
        })),
      },
      executionAvailable: !!(await this.settings.executionGatewayUrl(
        await this.settings.institutionOf(userId),
      )),
    };
  }

  async saveCode(userId: string, id: string, code: string) {
    const c = await this.ctx.load(userId);
    c.activity(id, 'EXPERIMENT');
    this.assertEditable(c, id, 'change the code');
    const current = c.codeWork(id);
    const row = await this.prisma.codeWork.upsert({
      where: { experimentId_studentId: { experimentId: id, studentId: userId } },
      // Changed code needs a fresh passing run before it can be submitted.
      update: { code, status: current?.code === code ? undefined : 'IN_PROGRESS' },
      create: { experimentId: id, studentId: userId, code, status: 'IN_PROGRESS' },
    });
    return { savedAt: row.updatedAt.toISOString(), status: row.status };
  }

  async run(userId: string, id: string) {
    const c = await this.ctx.load(userId);
    c.activity(id, 'EXPERIMENT');
    const institutionId = await this.settings.institutionOf(userId);
    await this.settings.assertStudentFeature(institutionId, 'codeExecution');
    if (!(await this.settings.executionGatewayUrl(institutionId))) {
      throw new AppError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'Code execution is not connected yet. Your code is saved; you can run it once the lab server is online.',
      );
    }
    // The execution gateway (hardware track) is called here once its API is agreed.
    throw new AppError(
      ErrorCode.SERVICE_UNAVAILABLE,
      'The execution gateway is not implemented yet.',
    );
  }

  /**
   * Sends the code to the teacher for code review. The code must have passed the visible tests
   * on its last run. Each submission is a new, immutable version; the teacher reviews it and
   * either verifies it or asks for a correction, after which the student submits again.
   */
  async submitCode(userId: string, id: string) {
    const c = await this.ctx.load(userId);
    const { course, activity } = c.activity(id, 'EXPERIMENT');
    this.assertEditable(c, id, 'submit the code');
    const code = c.codeWork(id);
    if (code?.status !== 'PASSED') {
      throw new AppError(
        ErrorCode.PRECONDITION_FAILED,
        'Run your code and pass the visible tests before submitting it.',
      );
    }
    const now = new Date();
    const versionNo = await this.prisma.$transaction(async (tx) => {
      const lab = await tx.labSubmission.upsert({
        where: { experimentId_studentId: { experimentId: id, studentId: userId } },
        update: {},
        create: { experimentId: id, studentId: userId },
      });
      const versionNo = lab.currentVersionNo + 1;
      await tx.labSubmissionVersion.create({
        data: { labSubmissionId: lab.id, versionNo, code: code.code, submittedAt: now },
      });
      await tx.labSubmission.update({
        where: { id: lab.id },
        data: { status: 'SUBMITTED', currentVersionNo: versionNo },
      });
      await tx.codeWork.update({
        where: { id: code.id },
        data: { submittedCode: code.code, submittedAt: now },
      });
      const student = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { fullName: true },
      });
      await tx.notification.createMany({
        data: course.staff.map((s) => ({
          userId: s.userId,
          type: 'lab_code_submitted',
          title: `Code submitted: ${activity.title}`,
          body: `${student.fullName} · ${course.title} · version ${versionNo}`,
          link: '/review',
        })),
      });
      return versionNo;
    });
    return { versionNo, submittedAt: now.toISOString() };
  }

  /** Code can't change while the teacher is reviewing it, or once it is verified. */
  private assertEditable(c: StudentContext, id: string, action: string) {
    const status = c.labSubmission(id)?.status ?? 'NOT_STARTED';
    if (!EDITABLE_LAB.has(status)) {
      throw AppError.invalidTransition(LAB_LABEL[status]!.toLowerCase(), action);
    }
  }

  /* ───────────── Assignments ───────────── */

  private assignmentItem(
    c: StudentContext,
    course: LoadedCourse,
    a: LoadedActivity,
  ): AssignmentItem {
    const asg = a.assignment!;
    const sub = c.submission(a.id);
    const review = c.grade(a.id);
    return {
      id: a.id,
      title: a.title,
      course: courseRef(course),
      opensAt: asg.opensAt.toISOString(),
      dueAt: asg.dueAt.toISOString(),
      cutoffAt: asg.cutoffAt.toISOString(),
      maxMarks: asg.maxMarks,
      state: c.assignmentState(asg),
      late: !!sub?.lastSubmittedAt && sub.lastSubmittedAt > asg.dueAt,
      score: review?.score != null ? Number(review.score) : null,
      submittedAt: sub?.lastSubmittedAt?.toISOString() ?? null,
    };
  }

  async assignments(userId: string): Promise<AssignmentItem[]> {
    const c = await this.ctx.load(userId);
    return c
      .allActivities()
      .filter((x) => x.activity.assignment && c.moduleState(x.activity.id).state === 'OPEN')
      .map((x) => this.assignmentItem(c, x.course, x.activity))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  private blockedReason(c: StudentContext, a: LoadedActivity): string | null {
    const asg = a.assignment!;
    const state = c.assignmentState(asg);
    const sub = c.submission(a.id);
    if (state === 'NOT_OPEN') return 'This assignment is not open yet.';
    if (state === 'RELEASED') return 'This assignment has been graded.';
    if (c.now > asg.cutoffAt) return 'The deadline for this assignment has passed.';
    if (state === 'SUBMITTED' && (sub?.currentVersionNo ?? 0) >= asg.maxAttempts) {
      return 'You have submitted. Your teacher will review it.';
    }
    return null;
  }

  async assignment(userId: string, id: string): Promise<AssignmentDetail> {
    const c = await this.ctx.load(userId);
    const { course, section, activity } = c.activity(id, 'ASSIGNMENT');
    const sub = c.submission(id);
    const versions = sub
      ? await this.prisma.submissionVersion.findMany({
          where: { submissionId: sub.id },
          orderBy: { versionNo: 'asc' },
          include: { file: true, _count: { select: { reviews: true } } },
        })
      : [];
    const latest = versions.at(-1);
    const questionFileId = activity.assignment!.questionFileId;
    const questionFile = questionFileId
      ? await this.prisma.storedFile.findUnique({ where: { id: questionFileId } })
      : null;
    const review = c.releasedReview(id);
    const blocked = this.blockedReason(c, activity);
    return {
      ...this.assignmentItem(c, course, activity),
      instructions: activity.assignment!.instructions,
      questionFile: questionFile ? fileRef(questionFile) : null,
      maxAttempts: activity.assignment!.maxAttempts,
      latePolicy: activity.assignment!.latePolicy as AssignmentDetail['latePolicy'],
      module: { id: section.id, title: section.title },
      draftBody: sub?.draftBody ?? '',
      draftSavedAt: sub?.draftSavedAt?.toISOString() ?? null,
      canSubmit: !blocked,
      canWithdraw:
        sub?.status === 'SUBMITTED' &&
        !!latest &&
        latest._count.reviews === 0 &&
        new Date() <= activity.assignment!.cutoffAt,
      blockedReason: blocked,
      versions: versions.map((v) => ({
        versionNo: v.versionNo,
        textBody: v.textBody,
        file: v.file ? fileRef(v.file) : null,
        submittedAt: v.submittedAt.toISOString(),
        late: v.late,
      })),
      feedback:
        review && review.releasedAt
          ? {
              score: review.score != null ? Number(review.score) : null,
              feedback: review.feedback,
              releasedAt: review.releasedAt.toISOString(),
              reviewer: review.reviewer,
            }
          : null,
    };
  }

  async saveDraft(userId: string, id: string, body: string) {
    const c = await this.ctx.load(userId);
    const { activity } = c.activity(id, 'ASSIGNMENT');
    const blocked = this.blockedReason(c, activity);
    if (blocked) throw new AppError(ErrorCode.INVALID_STATE_TRANSITION, blocked);
    const now = new Date();
    await this.prisma.submission.upsert({
      where: { assignmentId_studentId: { assignmentId: id, studentId: userId } },
      update: { draftBody: body, draftSavedAt: now },
      create: { assignmentId: id, studentId: userId, draftBody: body, draftSavedAt: now },
    });
    return { savedAt: now.toISOString() };
  }

  async submit(userId: string, id: string, body: string, fileId?: string) {
    const c = await this.ctx.load(userId);
    const { course, activity } = c.activity(id, 'ASSIGNMENT');
    const asg = activity.assignment!;
    const now = new Date();
    if (now > asg.cutoffAt) throw new AppError(ErrorCode.DEADLINE_PASSED);
    const blocked = this.blockedReason(c, activity);
    if (blocked) throw new AppError(ErrorCode.INVALID_STATE_TRANSITION, blocked);
    if (fileId) {
      // Only a PDF this student just uploaded, not already part of another submission.
      const file = await this.prisma.storedFile.findFirst({
        where: { id: fileId, uploadedById: userId, purpose: 'SUBMISSION' },
        include: { _count: { select: { submissionVersions: true } } },
      });
      if (!file || file._count.submissionVersions > 0) {
        throw AppError.validation([
          { path: 'fileId', code: 'invalid', message: 'Upload your PDF again.' },
        ]);
      }
    }
    const late = now > asg.dueAt;
    const versionNo = await this.prisma.$transaction(async (tx) => {
      const sub = await tx.submission.upsert({
        where: { assignmentId_studentId: { assignmentId: id, studentId: userId } },
        update: {},
        create: { assignmentId: id, studentId: userId },
      });
      if (sub.currentVersionNo >= asg.maxAttempts && sub.status !== 'RETURNED') {
        throw new AppError(ErrorCode.ATTEMPT_LIMIT_REACHED);
      }
      const n = sub.currentVersionNo + 1;
      await tx.submissionVersion.create({
        data: {
          submissionId: sub.id,
          versionNo: n,
          textBody: body,
          fileId: fileId ?? null,
          late,
          submittedAt: now,
        },
      });
      await tx.submission.update({
        where: { id: sub.id },
        data: {
          status: 'SUBMITTED',
          currentVersionNo: n,
          lastSubmittedAt: now,
          draftBody: body,
          draftSavedAt: now,
        },
      });
      const student = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { fullName: true },
      });
      await tx.notification.createMany({
        data: course.staff.map((s) => ({
          userId: s.userId,
          type: 'submission',
          title: `${late ? 'Late submission' : 'Submitted'}: ${activity.title}`,
          body: `${student.fullName} · ${course.title}`,
          link: '/review',
        })),
      });
      return n;
    });
    return { versionNo, late, submittedAt: now.toISOString() };
  }

  /**
   * Takes back the latest submission so the student can change it: only while it is waiting
   * for the teacher (SUBMITTED, no review on it) and before the late cutoff. The version and
   * its PDF are deleted and the attempt is given back. The stored object goes once the database
   * change has committed (a failure there only leaves an unreachable object behind).
   */
  async withdraw(userId: string, institutionId: string, id: string) {
    const c = await this.ctx.load(userId);
    const { activity } = c.activity(id, 'ASSIGNMENT');
    const asg = activity.assignment!;
    if (new Date() > asg.cutoffAt) throw new AppError(ErrorCode.DEADLINE_PASSED);
    const removed = await this.prisma.$transaction(async (tx) => {
      const sub = await tx.submission.findUnique({
        where: { assignmentId_studentId: { assignmentId: id, studentId: userId } },
        include: {
          versions: {
            orderBy: { versionNo: 'desc' },
            take: 2,
            include: { file: true, _count: { select: { reviews: true } } },
          },
        },
      });
      const [latest, previous] = sub?.versions ?? [];
      if (!sub || !latest || sub.status !== 'SUBMITTED' || latest._count.reviews > 0) {
        throw new AppError(
          ErrorCode.INVALID_STATE_TRANSITION,
          'Your teacher has started reviewing this, so it can no longer be removed.',
        );
      }
      await tx.submissionVersion.delete({ where: { id: latest.id } });
      if (latest.fileId) await tx.storedFile.delete({ where: { id: latest.fileId } });
      await tx.submission.update({
        where: { id: sub.id },
        data: {
          currentVersionNo: latest.versionNo - 1,
          lastSubmittedAt: previous?.submittedAt ?? null,
          // An earlier version that was handed back stays handed back; otherwise it stands.
          status: previous ? (previous._count.reviews > 0 ? 'RETURNED' : 'SUBMITTED') : 'DRAFT',
        },
      });
      await this.audit.record(
        {
          institutionId,
          actorId: userId,
          action: 'submission.withdrawn',
          entityType: 'submission',
          entityId: sub.id,
          before: { versionNo: latest.versionNo, fileId: latest.fileId },
        },
        tx,
      );
      return latest.file?.storageKey ?? null;
    });
    if (removed) await this.storage.delete(removed).catch(() => undefined);
    return { withdrawn: true };
  }

  /* ───────────── Attendance and calendar ───────────── */

  async attendance(userId: string, institutionId: string): Promise<AttendanceSummary> {
    const c = await this.ctx.load(userId);
    const overall = c.attendance();
    const history = c.sessions
      .filter((s) => s.takenAt && s.marks.length)
      .reverse()
      .map((s) => ({ ...c.sessionItem(s), status: s.marks[0]!.status }));
    // Weekly trend, Monday-based weeks.
    const weeks = new Map<string, { a: number; t: number }>();
    for (const h of [...history].reverse()) {
      const d = new Date(h.startsAt);
      const monday = new Date(d);
      monday.setHours(0, 0, 0, 0);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const key = monday.toISOString();
      const w = weeks.get(key) ?? { a: 0, t: 0 };
      if (h.status !== 'EXCUSED') {
        w.t++;
        if (h.status !== 'ABSENT') w.a++;
      }
      weeks.set(key, w);
    }
    return {
      threshold: await this.threshold(institutionId),
      overall: { total: overall.total, attended: overall.present + overall.late, pct: overall.pct },
      courses: c.courses.map((course) => ({
        course: courseRef(course),
        ...c.attendance(course.id),
      })),
      history,
      weekly: [...weeks.entries()].map(([weekStart, w]) => ({
        weekStart,
        pct: w.t ? Math.round((w.a / w.t) * 100) : null,
      })),
    };
  }

  async calendar(userId: string, from: Date, to: Date): Promise<CalendarEvent[]> {
    const c = await this.ctx.load(userId);
    const events: CalendarEvent[] = [];
    const inRange = (d: Date) => d >= from && d <= to;
    for (const s of c.sessions) {
      if (!inRange(s.startsAt)) continue;
      events.push({
        id: s.id,
        type: s.kind === 'LAB' ? 'lab' : s.kind === 'TUTORIAL' ? 'tutorial' : 'lecture',
        title: `${s.title}${s.room ? ` · ${s.room}` : ''}`,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        course: courseRef(c.course(s.courseId)),
        link: `/courses/${s.courseId}`,
      });
    }
    for (const { course, activity } of c.allActivities()) {
      const open = c.moduleState(activity.id).state === 'OPEN';
      if (activity.assignment && inRange(activity.assignment.dueAt)) {
        events.push({
          id: `a-${activity.id}`,
          type: 'assignment',
          title: activity.title,
          startsAt: activity.assignment.dueAt.toISOString(),
          endsAt: null,
          course: courseRef(course),
          link: open ? `/assignments/${activity.id}` : null,
          status: ASSIGNMENT_LABEL[c.assignmentState(activity.assignment)],
        });
      }
      if (activity.experiment && inRange(activity.experiment.dueAt)) {
        events.push({
          id: `e-${activity.id}`,
          type: 'experiment',
          title: `Exp ${activity.experiment.number}: ${activity.title}`,
          startsAt: activity.experiment.dueAt.toISOString(),
          endsAt: null,
          course: courseRef(course),
          link: open ? `/courses/${course.id}/experiments/${activity.id}` : null,
          status: c.experimentStatus(activity.id),
        });
      }
    }
    for (const course of c.courses) {
      for (const s of course.sections) {
        if (s.availableFrom && inRange(s.availableFrom)) {
          events.push({
            id: `m-${s.id}`,
            type: 'module',
            title: `Module opens: ${s.title}`,
            startsAt: s.availableFrom.toISOString(),
            endsAt: null,
            course: courseRef(course),
            link: `/courses/${course.id}`,
          });
        }
      }
    }
    // Published online exams, shown when they open.
    const exams = await this.prisma.exam.findMany({
      where: {
        courseId: { in: c.courses.map((x) => x.id) },
        status: { not: 'DRAFT' },
        opensAt: { gte: from, lte: to },
      },
      select: { id: true, courseId: true, title: true, opensAt: true, closesAt: true },
    });
    for (const e of exams) {
      events.push({
        id: `x-${e.id}`,
        type: 'exam',
        title: `Exam: ${e.title}`,
        startsAt: e.opensAt.toISOString(),
        endsAt: e.closesAt.toISOString(),
        course: courseRef(c.course(e.courseId)),
        link: `/courses/${e.courseId}/exams`,
      });
    }
    return events.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  /* ───────────── Notifications ───────────── */

  async notifications(userId: string): Promise<NotificationList> {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 60,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      unread,
      items: items.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        link: n.link,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  async markRead(userId: string, id: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (!count && !(await this.prisma.notification.findFirst({ where: { id, userId } }))) {
      throw AppError.notFound('Notification');
    }
  }

  async readAll(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  /* ───────────── Today, performance, tutor ───────────── */

  private feedback(c: StudentContext): FeedbackItem[] {
    const items: FeedbackItem[] = [];
    for (const { course, activity } of c.allActivities()) {
      if (activity.assignment) {
        const r = c.releasedReview(activity.id);
        if (r?.releasedAt) {
          items.push({
            id: `a-${activity.id}`,
            kind: 'ASSIGNMENT',
            title: activity.title,
            course: courseRef(course),
            status: r.action === 'RETURN' ? 'Returned' : 'Graded',
            score: r.score != null ? Number(r.score) : null,
            maxMarks: activity.assignment.maxMarks,
            comment: r.feedback,
            at: r.releasedAt.toISOString(),
            link: `/assignments/${activity.id}`,
          });
        }
      }
      if (activity.experiment) {
        const lab = c.labSubmission(activity.id);
        const r = lab?.reviews.find((x) => x.decision === 'VERIFY' || x.decision === 'CORRECTION');
        if (lab && r) {
          items.push({
            id: `l-${activity.id}`,
            kind: 'EXPERIMENT',
            title: activity.title,
            course: courseRef(course),
            status: r.decision === 'VERIFY' ? 'Verified' : 'Correction required',
            score: r.decision === 'VERIFY' ? (lab.marks ?? r.marks) : null,
            maxMarks: activity.experiment.maxMarks,
            comment: r.comment,
            at: r.createdAt.toISOString(),
            link: `/courses/${course.id}/experiments/${activity.id}`,
          });
        }
      }
    }
    return items.sort((a, b) => b.at.localeCompare(a.at));
  }

  private due(c: StudentContext): DueItem[] {
    const horizon = c.now.getTime() + 14 * DAY;
    const items: DueItem[] = [];
    for (const { course, activity } of c.openActivities()) {
      if (activity.assignment) {
        const state = c.assignmentState(activity.assignment);
        if (!['TODO', 'DRAFT', 'RETURNED'].includes(state)) continue;
        if (activity.assignment.dueAt.getTime() > horizon) continue;
        items.push({
          id: activity.id,
          kind: 'ASSIGNMENT',
          title: activity.title,
          course: courseRef(course),
          dueAt: activity.assignment.dueAt.toISOString(),
          status: c.now > activity.assignment.dueAt ? 'Overdue' : ASSIGNMENT_LABEL[state],
          link: `/assignments/${activity.id}`,
        });
      }
      if (activity.experiment && !c.isDone(activity)) {
        if (activity.experiment.dueAt.getTime() > horizon) continue;
        const status = c.experimentStatus(activity.id);
        items.push({
          id: activity.id,
          kind: 'EXPERIMENT',
          title: activity.title,
          course: courseRef(course),
          dueAt: activity.experiment.dueAt.toISOString(),
          status:
            c.now > activity.experiment.dueAt && status !== 'Correction required'
              ? 'Overdue'
              : status,
          link: `/courses/${course.id}/experiments/${activity.id}`,
        });
      }
    }
    return items.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  private labTotals(c: StudentContext) {
    const exps = c.allActivities().filter((x) => x.activity.experiment);
    return {
      total: exps.length,
      verified: exps.filter((x) => c.labSubmission(x.activity.id)?.status === 'VERIFIED').length,
    };
  }

  private releasedPct(c: StudentContext, courseId?: string) {
    let earned = 0;
    let possible = 0;
    for (const { course, activity } of c.allActivities()) {
      if (courseId && course.id !== courseId) continue;
      if (activity.assignment) {
        const r = c.grade(activity.id);
        if (r?.score != null) {
          earned += Number(r.score);
          possible += activity.assignment.maxMarks;
        }
      }
      if (activity.experiment) {
        const lab = c.labSubmission(activity.id);
        if (lab?.status === 'VERIFIED' && lab.marks != null) {
          earned += lab.marks;
          possible += activity.experiment.maxMarks;
        }
      }
    }
    return { earned, possible, pct: possible ? Math.round((earned / possible) * 100) : null };
  }

  async today(userId: string, institutionId: string): Promise<TodayResponse> {
    const c = await this.ctx.load(userId);
    const start = new Date(c.now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + DAY);
    const due = this.due(c);
    const lab = this.labTotals(c);

    // Continue with: the code the student touched last, else the first unfinished open activity.
    let continueWith: TodayResponse['continueWith'] = null;
    const open = c.openActivities();
    const touched = open
      .filter((x) => x.activity.experiment && c.codeWork(x.activity.id)?.status === 'IN_PROGRESS')
      .sort(
        (a, b) =>
          c.codeWork(b.activity.id)!.updatedAt.getTime() -
          c.codeWork(a.activity.id)!.updatedAt.getTime(),
      )[0];
    const pick = touched ?? open.find((x) => !c.isDone(x.activity));
    if (pick) {
      const a = pick.activity;
      continueWith = {
        id: a.id,
        kind: a.type,
        title: a.title,
        course: courseRef(pick.course),
        link:
          a.type === 'EXPERIMENT'
            ? `/courses/${pick.course.id}/experiments/${a.id}`
            : a.type === 'ASSIGNMENT'
              ? `/assignments/${a.id}`
              : `/courses/${pick.course.id}/resources/${a.id}`,
      };
    }

    return {
      stats: {
        attendancePct: c.attendance().pct,
        attendanceThreshold: await this.threshold(institutionId),
        dueThisWeek: due.filter((d) => new Date(d.dueAt).getTime() <= c.now.getTime() + 7 * DAY)
          .length,
        labsVerified: lab.verified,
        labsTotal: lab.total,
        averagePct: this.releasedPct(c).pct,
      },
      schedule: c.sessions
        .filter((s) => s.startsAt >= start && s.startsAt < end)
        .map((s) => c.sessionItem(s)),
      due,
      continueWith,
      courses: c.courses.map((course) => this.summary(c, course)),
      feedback: this.feedback(c).slice(0, 5),
      announcements: await this.announcements(
        c.courses.map((x) => x.id),
        4,
      ),
    };
  }

  async performance(userId: string): Promise<PerformanceResponse> {
    const c = await this.ctx.load(userId);
    const asgs = c.allActivities().filter((x) => x.activity.assignment);
    const lab = this.labTotals(c);
    const assignmentPct = (courseId?: string) => {
      let e = 0;
      let p = 0;
      for (const x of asgs) {
        if (courseId && x.course.id !== courseId) continue;
        const r = c.grade(x.activity.id);
        if (r?.score != null) {
          e += Number(r.score);
          p += x.activity.assignment!.maxMarks;
        }
      }
      return p ? Math.round((e / p) * 100) : null;
    };
    const labPct = lab.total ? Math.round((lab.verified / lab.total) * 100) : null;
    return {
      overall: {
        attendancePct: c.attendance().pct,
        assignmentsPct: assignmentPct(),
        labPct,
        labsVerified: lab.verified,
        labsTotal: lab.total,
        submitted: asgs.filter((x) => c.isDone(x.activity)).length,
        assignmentsTotal: asgs.length,
      },
      courses: c.courses.map((course) => {
        const exps = c
          .allActivities()
          .filter((x) => x.course.id === course.id && x.activity.experiment);
        const verified = exps.filter(
          (x) => c.labSubmission(x.activity.id)?.status === 'VERIFIED',
        ).length;
        const m = this.releasedPct(c, course.id);
        return {
          course: courseRef(course),
          attendancePct: c.attendance(course.id).pct,
          assignmentsPct: assignmentPct(course.id),
          labCompletion: exps.length ? Math.round((verified / exps.length) * 100) : 0,
          marksEarned: m.earned,
          marksPossible: m.possible,
        };
      }),
      timeline: this.feedback(c),
    };
  }

  async tutor(userId: string): Promise<TutorResponse> {
    const c = await this.ctx.load(userId);
    const open = c.openActivities().filter((x) => x.activity.experiment);
    const exps = await this.prisma.experiment.findMany({
      where: { activityId: { in: open.map((x) => x.activity.id) } },
      select: { activityId: true, number: true, vivaQuestions: true, practiceQuiz: true },
    });
    return {
      aiAvailable: !!(await this.settings.aiGatewayUrl(await this.settings.institutionOf(userId))),
      experiments: open.map((x) => {
        const e = exps.find((y) => y.activityId === x.activity.id)!;
        return {
          id: x.activity.id,
          number: e.number,
          title: x.activity.title,
          course: courseRef(x.course),
          viva: e.vivaQuestions as TutorResponse['experiments'][number]['viva'],
          quiz: e.practiceQuiz as TutorResponse['experiments'][number]['quiz'],
        };
      }),
    };
  }
}
