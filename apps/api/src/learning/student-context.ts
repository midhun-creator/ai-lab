import { Injectable } from '@nestjs/common';
import type {
  ActivityItem,
  AssignmentState,
  CourseRef,
  ModuleItem,
  PersonRef,
  SessionItem,
  Tint,
} from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Loads everything a student can see in one pass and derives visibility, locking,
 * completion and statuses from it. Every student endpoint goes through this, so the
 * rules live in one place (docs/state-machines.md §3–7).
 */

/** Lab code counts as done once it is with the teacher (unless they ask for a correction). */
const DONE_LAB = new Set(['SUBMITTED', 'IN_REVIEW', 'VERIFIED']);

async function load(prisma: PrismaService, userId: string) {
  const courses = await prisma.course.findMany({
    where: { status: 'PUBLISHED', enrolments: { some: { userId, status: 'ACTIVE' } } },
    orderBy: { code: 'asc' },
    include: {
      department: { select: { name: true } },
      semester: { select: { label: true } },
      staff: { include: { user: { select: { id: true, fullName: true } } } },
      sections: {
        where: { status: 'PUBLISHED' },
        orderBy: { position: 'asc' },
        include: {
          activities: {
            where: { status: 'PUBLISHED' },
            orderBy: { position: 'asc' },
            include: {
              resource: { select: { kind: true, minutes: true, url: true } },
              assignment: true,
              experiment: {
                select: { number: true, dueAt: true, maxMarks: true, activityId: true },
              },
            },
          },
        },
      },
    },
  });
  const activityIds = courses.flatMap((c) =>
    c.sections.flatMap((s) => s.activities.map((a) => a.id)),
  );
  const courseIds = courses.map((c) => c.id);
  const [completions, submissions, codeWork, labSubmissions, sessions] = await Promise.all([
    prisma.activityCompletion.findMany({ where: { userId, activityId: { in: activityIds } } }),
    prisma.submission.findMany({
      where: { studentId: userId, assignmentId: { in: activityIds } },
      include: {
        reviews: {
          where: { releasedAt: { not: null } },
          orderBy: { createdAt: 'desc' },
          include: { reviewer: { select: { id: true, fullName: true } } },
        },
      },
    }),
    prisma.codeWork.findMany({ where: { studentId: userId, experimentId: { in: activityIds } } }),
    prisma.labSubmission.findMany({
      where: { studentId: userId, experimentId: { in: activityIds } },
      include: {
        reviews: {
          orderBy: { createdAt: 'desc' },
          include: {
            reviewer: { select: { id: true, fullName: true } },
            version: { select: { versionNo: true } },
          },
        },
      },
    }),
    prisma.classSession.findMany({
      where: { courseId: { in: courseIds } },
      orderBy: { startsAt: 'asc' },
      include: { marks: { where: { studentId: userId } } },
    }),
  ]);
  return { courses, completions, submissions, codeWork, labSubmissions, sessions };
}

type Loaded = Awaited<ReturnType<typeof load>>;
export type LoadedCourse = Loaded['courses'][number];
export type LoadedActivity = LoadedCourse['sections'][number]['activities'][number];

export const courseRef = (c: {
  id: string;
  code: string;
  title: string;
  tint: string;
}): CourseRef => ({
  id: c.id,
  code: c.code,
  title: c.title,
  tint: c.tint as Tint,
});

export const LAB_LABEL: Record<string, string> = {
  NOT_STARTED: 'Not started',
  SUBMITTED: 'Submitted',
  IN_REVIEW: 'In code review',
  CORRECTION_REQUESTED: 'Correction required',
  VERIFIED: 'Verified',
};
export const ASSIGNMENT_LABEL: Record<AssignmentState, string> = {
  NOT_OPEN: 'Not open',
  TODO: 'To do',
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  RETURNED: 'Returned',
  RELEASED: 'Graded',
  MISSED: 'Missed',
};

export class StudentContext {
  readonly now = new Date();
  private readonly completionSet: Set<string>;
  private readonly subByAssignment: Map<string, Loaded['submissions'][number]>;
  private readonly codeByExp: Map<string, Loaded['codeWork'][number]>;
  private readonly labByExp: Map<string, Loaded['labSubmissions'][number]>;
  /** activityId → module state of its module. */
  private readonly moduleStateOf = new Map<
    string,
    { state: ModuleItem['state']; reason: string | null }
  >();
  private readonly activityIndex = new Map<
    string,
    { course: LoadedCourse; section: LoadedCourse['sections'][number]; activity: LoadedActivity }
  >();

  constructor(
    readonly userId: string,
    private readonly data: Loaded,
  ) {
    this.completionSet = new Set(data.completions.map((c) => c.activityId));
    this.subByAssignment = new Map(data.submissions.map((s) => [s.assignmentId, s]));
    this.codeByExp = new Map(data.codeWork.map((c) => [c.experimentId, c]));
    this.labByExp = new Map(data.labSubmissions.map((r) => [r.experimentId, r]));
    for (const course of data.courses) {
      let prevDone = true;
      let prevTitle = '';
      for (const section of course.sections) {
        let state: ModuleItem['state'] = 'OPEN';
        let reason: string | null = null;
        if (section.availableFrom && section.availableFrom > this.now) {
          state = 'SCHEDULED';
          reason = 'Opens on a set date';
        } else if (section.requiresPrevious && !prevDone) {
          state = 'LOCKED';
          reason = `Complete “${prevTitle}” to unlock`;
        }
        const visible = section.activities.filter((a) => this.visible(a));
        const done = state === 'OPEN' && visible.every((a) => this.isDone(a));
        prevDone = done;
        prevTitle = section.title;
        for (const a of section.activities) {
          this.moduleStateOf.set(a.id, { state, reason });
          this.activityIndex.set(a.id, { course, section, activity: a });
        }
      }
    }
  }

  get courses() {
    return this.data.courses;
  }
  get sessions() {
    return this.data.sessions;
  }

  course(id: string) {
    const c = this.data.courses.find((x) => x.id === id);
    if (!c) throw AppError.notFound('Course');
    return c;
  }

  /** The activity, if the student may open it now. Throws 404 if unknown, 403 if locked. */
  activity(id: string, type?: LoadedActivity['type']) {
    const hit = this.activityIndex.get(id);
    if (!hit || (type && hit.activity.type !== type) || !this.visible(hit.activity)) {
      throw AppError.notFound(type ? type.toLowerCase() : 'Activity');
    }
    const ms = this.moduleStateOf.get(id)!;
    if (ms.state !== 'OPEN')
      throw AppError.forbidden(`This module is locked. ${ms.reason ?? ''}`.trim());
    return hit;
  }

  visible(a: LoadedActivity) {
    return !a.availableFrom || a.availableFrom <= this.now;
  }
  moduleState(activityId: string) {
    return this.moduleStateOf.get(activityId)!;
  }

  submission(assignmentId: string) {
    return this.subByAssignment.get(assignmentId);
  }
  /**
   * The teacher's released word on an assignment: the grade once RELEASED, or the reason while
   * it is RETURNED. Nothing while it is with the teacher again (resubmitted or being regraded).
   */
  releasedReview(assignmentId: string) {
    const sub = this.submission(assignmentId);
    if (sub?.status !== 'RELEASED' && sub?.status !== 'RETURNED') return undefined;
    return sub.reviews[0];
  }
  /** The released grade (score) on an assignment, if any. */
  grade(assignmentId: string) {
    const r = this.releasedReview(assignmentId);
    return r?.action === 'GRADE' ? r : undefined;
  }
  codeWork(experimentId: string) {
    return this.codeByExp.get(experimentId);
  }
  /** The student's submitted code for an experiment and its reviews, if they have submitted. */
  labSubmission(experimentId: string) {
    return this.labByExp.get(experimentId);
  }

  isDone(a: LoadedActivity) {
    if (a.type === 'RESOURCE') return this.completionSet.has(a.id);
    if (a.type === 'ASSIGNMENT') return (this.submission(a.id)?.currentVersionNo ?? 0) > 0;
    if (a.type === 'EXPERIMENT') return DONE_LAB.has(this.labSubmission(a.id)?.status ?? '');
    return false;
  }

  assignmentState(a: NonNullable<LoadedActivity['assignment']>): AssignmentState {
    const sub = this.submission(a.activityId);
    if (sub?.status === 'RELEASED') return 'RELEASED';
    if (sub?.status === 'RETURNED') return 'RETURNED';
    if (sub && sub.currentVersionNo > 0) return 'SUBMITTED';
    if (this.now < a.opensAt) return 'NOT_OPEN';
    if (this.now > a.cutoffAt) return 'MISSED';
    if (sub?.draftBody.trim()) return 'DRAFT';
    return 'TODO';
  }

  experimentStatus(experimentId: string) {
    const lab = this.labSubmission(experimentId);
    const code = this.codeWork(experimentId);
    if (lab && lab.status !== 'NOT_STARTED') return LAB_LABEL[lab.status]!;
    if (code?.status === 'PASSED' || code?.status === 'SUBMITTED') return 'Code passed';
    if (code && code.status !== 'NOT_STARTED') return 'In progress';
    return 'Not started';
  }

  activityItem(a: LoadedActivity): ActivityItem {
    const meta: ActivityItem['meta'] = {};
    if (a.resource) {
      meta.resourceKind = a.resource.kind;
      meta.minutes = a.resource.minutes;
      meta.url = a.resource.url;
    }
    if (a.assignment) {
      meta.dueAt = a.assignment.dueAt.toISOString();
      meta.maxMarks = a.assignment.maxMarks;
      meta.status = ASSIGNMENT_LABEL[this.assignmentState(a.assignment)];
    }
    if (a.experiment) {
      meta.experimentNo = a.experiment.number;
      meta.dueAt = a.experiment.dueAt.toISOString();
      meta.maxMarks = a.experiment.maxMarks;
      meta.status = this.experimentStatus(a.id);
    }
    return { id: a.id, kind: a.type, title: a.title, completed: this.isDone(a), meta };
  }

  modules(course: LoadedCourse): ModuleItem[] {
    return course.sections.map((s) => {
      const visible = s.activities.filter((a) => this.visible(a));
      const first = s.activities[0];
      const ms = first
        ? this.moduleStateOf.get(first.id)!
        : this.emptyModuleState(course, s.position);
      const done = visible.filter((a) => this.isDone(a)).length;
      return {
        id: s.id,
        position: s.position,
        title: s.title,
        summary: s.summary,
        state: ms.state,
        availableFrom: s.availableFrom?.toISOString() ?? null,
        lockReason: ms.reason,
        progress: visible.length ? Math.round((done / visible.length) * 100) : 0,
        activities: visible.map((a) => this.activityItem(a)),
      };
    });
  }

  /** State of a module with no activities: same rules, computed directly. */
  private emptyModuleState(course: LoadedCourse, position: number) {
    const idx = course.sections.findIndex((s) => s.position === position);
    const s = course.sections[idx]!;
    if (s.availableFrom && s.availableFrom > this.now) {
      return { state: 'SCHEDULED' as const, reason: 'Opens on a set date' };
    }
    if (s.requiresPrevious && idx > 0) {
      const prev = course.sections[idx - 1]!;
      const prevOpen = prev.activities[0]
        ? this.moduleStateOf.get(prev.activities[0].id)!.state === 'OPEN'
        : true;
      const prevDone =
        prevOpen && prev.activities.filter((a) => this.visible(a)).every((a) => this.isDone(a));
      if (!prevDone)
        return { state: 'LOCKED' as const, reason: `Complete “${prev.title}” to unlock` };
    }
    return { state: 'OPEN' as const, reason: null };
  }

  /** All activities the student can open right now, with their course and module. */
  openActivities() {
    return [...this.activityIndex.values()].filter(
      (x) => this.visible(x.activity) && this.moduleStateOf.get(x.activity.id)!.state === 'OPEN',
    );
  }
  allActivities() {
    return [...this.activityIndex.values()].filter((x) => this.visible(x.activity));
  }

  courseProgress(course: LoadedCourse) {
    const acts = course.sections.flatMap((s) => s.activities.filter((a) => this.visible(a)));
    if (!acts.length) return 0;
    return Math.round((acts.filter((a) => this.isDone(a)).length / acts.length) * 100);
  }

  teachers(course: LoadedCourse): PersonRef[] {
    return course.staff.map((s) => s.user);
  }

  sessionItem(s: Loaded['sessions'][number]): SessionItem {
    const c = this.data.courses.find((x) => x.id === s.courseId)!;
    return {
      id: s.id,
      kind: s.kind,
      title: s.title,
      room: s.room,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      course: courseRef(c),
    };
  }

  /** Attendance for a set of sessions. Late counts as attended; excused is left out of the total. */
  attendance(courseId?: string) {
    const taken = this.data.sessions.filter(
      (s) => s.takenAt && (!courseId || s.courseId === courseId) && s.marks.length,
    );
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const s of taken) {
      const st = s.marks[0]!.status;
      if (st === 'PRESENT') present++;
      else if (st === 'LATE') late++;
      else if (st === 'ABSENT') absent++;
    }
    const total = present + late + absent;
    return {
      total,
      present,
      late,
      absent,
      pct: total ? Math.round(((present + late) / total) * 100) : null,
    };
  }
}

@Injectable()
export class StudentContextLoader {
  constructor(private readonly prisma: PrismaService) {}

  async load(userId: string) {
    return new StudentContext(userId, await load(this.prisma, userId));
  }
}
