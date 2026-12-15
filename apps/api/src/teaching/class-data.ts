import type {
  DeadlineItem,
  ReviewStudent,
  RiskFlag,
  RosterRow,
  TeacherSessionItem,
  Tint,
} from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

/**
 * Everything the teacher workspace shows about a set of classes, loaded in one go: students,
 * sessions and their marks, published assignments and experiments with their submissions.
 * The numbers follow the student side exactly (late counts as attended, excused is left out),
 * so a teacher and a student never see two different percentages.
 */

export const courseRef = (c: { id: string; code: string; title: string; tint: string }) => ({
  id: c.id,
  code: c.code,
  title: c.title,
  tint: c.tint as Tint,
});

/** Missing this many assignments (past their cutoff) flags a student. */
const MISSED_FLAG = 2;

export async function threshold(prisma: PrismaService, institutionId: string) {
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: institutionId } });
  return SettingsService.merge(inst.settings).academic.attendanceThreshold;
}

/** The caller's staff rows on live courses: courseId → role. */
export async function staffCourses(prisma: PrismaService, userId: string) {
  const rows = await prisma.courseStaff.findMany({
    where: { userId, course: { status: { not: 'ARCHIVED' } } },
    select: { courseId: true, role: true },
  });
  return new Map(rows.map((r) => [r.courseId, r.role]));
}

/** The caller's role on one course; a 404 when they aren't staff on it. */
export async function staffRole(prisma: PrismaService, userId: string, courseId: string) {
  const row = await prisma.courseStaff.findUnique({
    where: { courseId_userId: { courseId, userId } },
  });
  if (!row) throw AppError.notFound('Course');
  return row.role;
}

/** Creating, publishing and configuring is for the course teacher. */
export async function assertCourseTeacher(prisma: PrismaService, userId: string, courseId: string) {
  const role = await staffRole(prisma, userId, courseId);
  if (role !== 'TEACHER') {
    throw AppError.forbidden('Only the course teacher can change this course.');
  }
}

const pct = (a: number, t: number) => (t ? Math.round((a / t) * 100) : null);

export async function loadClasses(prisma: PrismaService, courseIds: string[]) {
  const [courses, enrolments, sessions, assignments, experiments, openSubs, openLabs, graded] =
    await Promise.all([
      prisma.course.findMany({
        where: { id: { in: courseIds } },
        include: {
          semester: { select: { label: true } },
          department: { select: { name: true } },
          _count: { select: { sections: true } },
        },
        orderBy: { code: 'asc' },
      }),
      prisma.courseEnrolment.findMany({
        where: { courseId: { in: courseIds }, status: 'ACTIVE' },
        select: {
          courseId: true,
          user: {
            select: {
              id: true,
              fullName: true,
              studentProfile: { select: { registrationNo: true } },
            },
          },
        },
      }),
      prisma.classSession.findMany({
        where: { courseId: { in: courseIds } },
        include: { marks: { select: { studentId: true, status: true } } },
        orderBy: { startsAt: 'asc' },
      }),
      prisma.activity.findMany({
        where: { courseId: { in: courseIds }, type: 'ASSIGNMENT', status: 'PUBLISHED' },
        select: {
          id: true,
          title: true,
          courseId: true,
          assignment: {
            select: {
              dueAt: true,
              cutoffAt: true,
              submissions: {
                where: { currentVersionNo: { gt: 0 } },
                select: { studentId: true },
              },
            },
          },
        },
      }),
      prisma.activity.findMany({
        where: { courseId: { in: courseIds }, type: 'EXPERIMENT', status: 'PUBLISHED' },
        select: {
          id: true,
          title: true,
          courseId: true,
          experiment: {
            select: {
              dueAt: true,
              labSubmissions: {
                where: { status: { not: 'NOT_STARTED' } },
                select: { studentId: true, status: true },
              },
            },
          },
        },
      }),
      prisma.submission.groupBy({
        by: ['assignmentId'],
        where: {
          status: { in: ['SUBMITTED', 'GRADING'] },
          currentVersionNo: { gt: 0 },
          assignment: { activity: { courseId: { in: courseIds } } },
        },
        _count: { _all: true },
      }),
      prisma.labSubmission.findMany({
        where: {
          status: { in: ['SUBMITTED', 'IN_REVIEW'] },
          experiment: { activity: { courseId: { in: courseIds } } },
        },
        select: { experiment: { select: { activity: { select: { courseId: true } } } } },
      }),
      prisma.submission.findMany({
        where: { status: 'GRADED', assignment: { activity: { courseId: { in: courseIds } } } },
        select: { assignment: { select: { activity: { select: { courseId: true } } } } },
      }),
    ]);
  return {
    courses,
    enrolments,
    sessions,
    assignments,
    experiments,
    openSubs,
    openLabs,
    graded,
  };
}

export type Loaded = Awaited<ReturnType<typeof loadClasses>>;

/** Derived views over one load. */
export class ClassData {
  readonly now = new Date();
  constructor(
    readonly d: Loaded,
    readonly threshold: number,
  ) {}

  course(id: string) {
    const c = this.d.courses.find((x) => x.id === id);
    if (!c) throw AppError.notFound('Course');
    return c;
  }

  students(courseId: string): ReviewStudent[] {
    return this.d.enrolments
      .filter((e) => e.courseId === courseId)
      .map((e) => ({
        id: e.user.id,
        fullName: e.user.fullName,
        registrationNo: e.user.studentProfile?.registrationNo ?? null,
      }))
      .sort((a, b) =>
        (a.registrationNo ?? a.fullName).localeCompare(b.registrationNo ?? b.fullName),
      );
  }

  sessionItem(s: Loaded['sessions'][number]): TeacherSessionItem {
    const c = this.course(s.courseId);
    const taken = s.takenAt && s.marks.length;
    return {
      id: s.id,
      course: courseRef(c),
      kind: s.kind,
      title: s.title,
      room: s.room,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      takenAt: s.takenAt?.toISOString() ?? null,
      attended: taken
        ? s.marks.filter((m) => m.status !== 'ABSENT' && m.status !== 'EXCUSED').length
        : null,
      enrolled: this.d.enrolments.filter((e) => e.courseId === s.courseId).length,
    };
  }

  /** One student's attendance in one class (or all their classes here). */
  attendance(studentId: string, courseId?: string) {
    let attended = 0;
    let total = 0;
    for (const s of this.d.sessions) {
      if (!s.takenAt || (courseId && s.courseId !== courseId)) continue;
      const m = s.marks.find((x) => x.studentId === studentId);
      if (!m || m.status === 'EXCUSED') continue;
      total++;
      if (m.status !== 'ABSENT') attended++;
    }
    return { attended, total, pct: pct(attended, total) };
  }

  /** Class average: every taken mark in the class, excused left out. */
  classAttendance(courseId: string) {
    let attended = 0;
    let total = 0;
    let taken = 0;
    for (const s of this.d.sessions) {
      if (s.courseId !== courseId || !s.takenAt || !s.marks.length) continue;
      taken++;
      for (const m of s.marks) {
        if (m.status === 'EXCUSED') continue;
        total++;
        if (m.status !== 'ABSENT') attended++;
      }
    }
    return { pct: pct(attended, total), taken };
  }

  row(student: ReviewStudent, courseId: string): RosterRow {
    const att = this.attendance(student.id, courseId);
    const asg = this.d.assignments.filter((a) => a.courseId === courseId && a.assignment);
    const submitted = asg.filter((a) =>
      a.assignment!.submissions.some((s) => s.studentId === student.id),
    ).length;
    const due = asg.filter((a) => a.assignment!.dueAt <= this.now).length;
    const missed = asg.filter(
      (a) =>
        a.assignment!.cutoffAt < this.now &&
        !a.assignment!.submissions.some((s) => s.studentId === student.id),
    ).length;
    const exps = this.d.experiments.filter((e) => e.courseId === courseId && e.experiment);
    const mine = exps
      .map((e) => e.experiment!.labSubmissions.find((l) => l.studentId === student.id))
      .filter((l) => !!l);
    const risk: RiskFlag[] = [];
    if (att.pct != null && att.pct < this.threshold) risk.push('ATTENDANCE');
    if (missed >= MISSED_FLAG) risk.push('MISSING_WORK');
    return {
      student,
      attendance: att,
      assignments: { submitted, due, total: asg.length },
      lab: {
        verified: mine.filter((l) => l.status === 'VERIFIED').length,
        submitted: mine.length,
        total: exps.length,
      },
      risk,
    };
  }

  /** Assignments past their cutoff with nothing from this student. */
  missed(studentId: string, courseId: string) {
    return this.d.assignments.filter(
      (a) =>
        a.courseId === courseId &&
        a.assignment &&
        a.assignment.cutoffAt < this.now &&
        !a.assignment.submissions.some((s) => s.studentId === studentId),
    ).length;
  }

  roster(courseId: string) {
    return this.students(courseId).map((s) => this.row(s, courseId));
  }

  toReview(courseId: string) {
    const subs = this.d.openSubs
      .filter((g) =>
        this.d.assignments.some((a) => a.id === g.assignmentId && a.courseId === courseId),
      )
      .reduce((n, g) => n + g._count._all, 0);
    const labs = this.d.openLabs.filter((l) => l.experiment.activity.courseId === courseId).length;
    return subs + labs;
  }

  toRelease(courseId?: string) {
    return this.d.graded.filter((g) => !courseId || g.assignment.activity.courseId === courseId)
      .length;
  }

  nextSession(courseId: string) {
    const s = this.d.sessions.find((x) => x.courseId === courseId && x.endsAt >= this.now);
    return s ? this.sessionItem(s) : null;
  }

  deadlines(from: Date, to: Date, courseId?: string): DeadlineItem[] {
    const items: DeadlineItem[] = [];
    const enrolled = (id: string) => this.d.enrolments.filter((e) => e.courseId === id).length;
    for (const a of this.d.assignments) {
      if (!a.assignment || (courseId && a.courseId !== courseId)) continue;
      const due = a.assignment.dueAt;
      if (due < from || due > to) continue;
      items.push({
        id: a.id,
        kind: 'ASSIGNMENT',
        title: a.title,
        course: courseRef(this.course(a.courseId)),
        dueAt: due.toISOString(),
        submitted: a.assignment.submissions.length,
        enrolled: enrolled(a.courseId),
      });
    }
    for (const e of this.d.experiments) {
      if (!e.experiment || (courseId && e.courseId !== courseId)) continue;
      const due = e.experiment.dueAt;
      if (due < from || due > to) continue;
      items.push({
        id: e.id,
        kind: 'EXPERIMENT',
        title: e.title,
        course: courseRef(this.course(e.courseId)),
        dueAt: due.toISOString(),
        submitted: e.experiment.labSubmissions.length,
        enrolled: enrolled(e.courseId),
      });
    }
    return items.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }
}
