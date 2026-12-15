import { Injectable } from '@nestjs/common';
import type { StudentSubmissionItem, SubmissionStage } from '@ailab/contracts';
import { PrismaService } from '../prisma/prisma.service.js';
import { ASSIGNMENT_LABEL, courseRef, LAB_LABEL, StudentContextLoader } from './student-context.js';

const ASSIGNMENT_STAGE: Record<string, SubmissionStage> = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  GRADING: 'IN_REVIEW',
  // Marked but not released: still with the teacher as far as the student can tell.
  GRADED: 'IN_REVIEW',
  RETURNED: 'RETURNED',
  RELEASED: 'COMPLETED',
};
const LAB_STAGE: Record<string, SubmissionStage> = {
  SUBMITTED: 'SUBMITTED',
  IN_REVIEW: 'IN_REVIEW',
  CORRECTION_REQUESTED: 'RETURNED',
  VERIFIED: 'COMPLETED',
};

const latest = (...ds: (Date | null | undefined)[]) =>
  new Date(Math.max(...ds.filter((d): d is Date => !!d).map((d) => d.getTime())));

/**
 * Everything a student has started or handed in, assignments and lab code together. It is
 * built from the same per-student context as their assignment and lab pages, so it shows only
 * their own work, in courses they are enrolled in, on activities they can see; and marks and
 * feedback only where those pages show them.
 */
@Injectable()
export class StudentSubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ctx: StudentContextLoader,
  ) {}

  async list(userId: string): Promise<StudentSubmissionItem[]> {
    const c = await this.ctx.load(userId);
    const visible = c.allActivities();
    const asgIds = visible.filter((x) => x.activity.assignment).map((x) => x.activity.id);
    const expIds = visible.filter((x) => x.activity.experiment).map((x) => x.activity.id);
    const [asgVersions, labVersions] = await Promise.all([
      this.prisma.submissionVersion.findMany({
        where: { submission: { studentId: userId, assignmentId: { in: asgIds } } },
        orderBy: { versionNo: 'desc' },
        distinct: ['submissionId'],
        select: { submissionId: true, late: true },
      }),
      this.prisma.labSubmissionVersion.findMany({
        where: { labSubmission: { studentId: userId, experimentId: { in: expIds } } },
        orderBy: { versionNo: 'desc' },
        distinct: ['labSubmissionId'],
        select: { labSubmissionId: true, submittedAt: true },
      }),
    ]);
    const lateBySub = new Map(asgVersions.map((v) => [v.submissionId, v.late]));
    const labSentAt = new Map(labVersions.map((v) => [v.labSubmissionId, v.submittedAt]));
    const out: StudentSubmissionItem[] = [];

    for (const { course, activity } of visible) {
      if (activity.assignment) {
        const a = activity.assignment;
        const sub = c.submission(activity.id);
        if (!sub) continue;
        const sent = sub.currentVersionNo > 0;
        if (!sent && !sub.draftBody.trim()) continue;
        const review = c.releasedReview(activity.id);
        const grade = c.grade(activity.id);
        const stage = sent ? (ASSIGNMENT_STAGE[sub.status] ?? 'SUBMITTED') : 'DRAFT';
        out.push({
          id: activity.id,
          kind: 'ASSIGNMENT',
          title: activity.title,
          course: courseRef(course),
          stage,
          status: stage === 'IN_REVIEW' ? 'Under review' : ASSIGNMENT_LABEL[c.assignmentState(a)],
          submittedAt: sub.lastSubmittedAt?.toISOString() ?? null,
          updatedAt: latest(
            sub.lastSubmittedAt,
            sub.draftSavedAt,
            review?.releasedAt,
          ).toISOString(),
          version: sub.currentVersionNo,
          marks: grade?.score != null ? Number(grade.score) : null,
          maxMarks: a.maxMarks,
          feedback: review?.feedback?.trim() || null,
          late: lateBySub.get(sub.id) ?? false,
        });
      }
      if (activity.experiment) {
        const lab = c.labSubmission(activity.id);
        const code = c.codeWork(activity.id);
        if (lab && lab.status !== 'NOT_STARTED') {
          const sentAt = labSentAt.get(lab.id) ?? null;
          const lastReview = lab.reviews[0];
          out.push({
            id: activity.id,
            kind: 'LAB',
            title: `Experiment ${activity.experiment.number}: ${activity.title}`,
            course: courseRef(course),
            stage: LAB_STAGE[lab.status] ?? 'SUBMITTED',
            status: LAB_LABEL[lab.status]!,
            submittedAt: sentAt?.toISOString() ?? null,
            updatedAt: latest(sentAt, lastReview?.createdAt, lab.verifiedAt).toISOString(),
            version: lab.currentVersionNo,
            marks: lab.marks,
            maxMarks: activity.experiment.maxMarks,
            feedback: lastReview?.comment.trim() || null,
            late: !!sentAt && sentAt > activity.experiment.dueAt,
          });
        } else if (code && code.status !== 'NOT_STARTED' && code.code.trim()) {
          // Code written in the lab but not yet sent to the teacher.
          out.push({
            id: activity.id,
            kind: 'LAB',
            title: `Experiment ${activity.experiment.number}: ${activity.title}`,
            course: courseRef(course),
            stage: 'DRAFT',
            status: c.experimentStatus(activity.id),
            submittedAt: null,
            updatedAt: code.updatedAt.toISOString(),
            version: 0,
            marks: null,
            maxMarks: activity.experiment.maxMarks,
            feedback: null,
            late: false,
          });
        }
      }
    }
    return out.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
  }
}
