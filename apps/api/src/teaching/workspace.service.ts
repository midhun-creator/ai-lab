import { Injectable } from '@nestjs/common';
import {
  ASSESSMENT_SCHEMES,
  type ActivityEvent,
  type ClassOverview,
  type ClassRoster,
  type GradebookClass,
  type RiskFlag,
  type TeacherClassItem,
  type TeacherOverview,
  type TeacherSchedule,
  type TeacherStudentRow,
} from '@ailab/contracts';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ClassData,
  courseRef,
  loadClasses,
  staffCourses,
  staffRole,
  threshold,
} from './class-data.js';

const DAY = 864e5;

/** The teacher's views across classes: overview, class list, one class, people, schedule. */
@Injectable()
export class WorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  private async data(userId: string, institutionId: string, only?: string) {
    const staff = await staffCourses(this.prisma, userId);
    if (only && !staff.has(only)) {
      await staffRole(this.prisma, userId, only); // 404
    }
    const ids = only ? [only] : [...staff.keys()];
    const [loaded, t] = await Promise.all([
      loadClasses(this.prisma, ids),
      threshold(this.prisma, institutionId),
    ]);
    return { staff, c: new ClassData(loaded, t) };
  }

  private classItem(c: ClassData, role: 'TEACHER' | 'ASSISTANT', id: string): TeacherClassItem {
    const course = c.course(id);
    const att = c.classAttendance(id);
    return {
      ...courseRef(course),
      status: course.status,
      semester: course.semester.label,
      kind: course.assessment,
      role,
      students: c.students(id).length,
      attendancePct: att.pct,
      sessionsTaken: att.taken,
      toReview: c.toReview(id),
      atRisk: c.roster(id).filter((r) => r.risk.length).length,
      modules: course._count.sections,
      nextSession: c.nextSession(id),
    };
  }

  async classes(userId: string, institutionId: string): Promise<TeacherClassItem[]> {
    const { staff, c } = await this.data(userId, institutionId);
    return c.d.courses.map((course) => this.classItem(c, staff.get(course.id)!, course.id));
  }

  async overview(userId: string, institutionId: string): Promise<TeacherOverview> {
    const { staff, c } = await this.data(userId, institutionId);
    const ids = [...staff.keys()];
    const now = c.now;
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart.getTime() + DAY);
    const today = c.d.sessions
      .filter((s) => s.startsAt >= dayStart && s.startsAt < dayEnd)
      .map((s) => c.sessionItem(s));
    const attendanceDue = c.d.sessions
      .filter(
        (s) =>
          !s.takenAt &&
          s.startsAt < dayStart &&
          s.startsAt >= new Date(dayStart.getTime() - 14 * DAY),
      )
      .map((s) => c.sessionItem(s))
      .reverse();
    const classes = c.d.courses.map((course) =>
      this.classItem(c, staff.get(course.id)!, course.id),
    );
    const atRisk = new Set<string>();
    for (const id of ids) for (const r of c.roster(id)) if (r.risk.length) atRisk.add(r.student.id);
    const toVerify = c.d.openLabs.length;
    const toGrade = c.d.openSubs.reduce((n, g) => n + g._count._all, 0);
    const startedUntaken = today.filter((s) => !s.takenAt && new Date(s.startsAt) <= now).length;

    return {
      counts: {
        toGrade,
        toVerify,
        toRelease: c.toRelease(),
        attendanceDue: attendanceDue.length + startedUntaken,
        atRisk: atRisk.size,
      },
      today,
      attendanceDue,
      classes,
      deadlines: c.deadlines(now, new Date(now.getTime() + 14 * DAY)),
      activity: await this.activity(ids),
      threshold: c.threshold,
    };
  }

  /** The latest work handed in across these classes. */
  private async activity(courseIds: string[]): Promise<ActivityEvent[]> {
    const [subs, labs] = await Promise.all([
      this.prisma.submissionVersion.findMany({
        where: { submission: { assignment: { activity: { courseId: { in: courseIds } } } } },
        orderBy: { submittedAt: 'desc' },
        take: 12,
        select: {
          id: true,
          submittedAt: true,
          late: true,
          submission: {
            select: {
              id: true,
              student: { select: { id: true, fullName: true } },
              assignment: {
                select: { activity: { select: { title: true, course: true } } },
              },
            },
          },
        },
      }),
      this.prisma.labSubmissionVersion.findMany({
        where: { labSubmission: { experiment: { activity: { courseId: { in: courseIds } } } } },
        orderBy: { submittedAt: 'desc' },
        take: 12,
        select: {
          id: true,
          submittedAt: true,
          labSubmission: {
            select: {
              id: true,
              student: { select: { id: true, fullName: true } },
              experiment: { select: { activity: { select: { title: true, course: true } } } },
            },
          },
        },
      }),
    ]);
    const events: ActivityEvent[] = [
      ...subs.map((v) => ({
        id: v.id,
        kind: 'SUBMISSION' as const,
        student: v.submission.student,
        title: v.submission.assignment.activity.title,
        course: courseRef(v.submission.assignment.activity.course),
        at: v.submittedAt.toISOString(),
        late: v.late,
        link: `/review/submissions/${v.submission.id}`,
      })),
      ...labs.map((v) => ({
        id: v.id,
        kind: 'LAB_CODE' as const,
        student: v.labSubmission.student,
        title: v.labSubmission.experiment.activity.title,
        course: courseRef(v.labSubmission.experiment.activity.course),
        at: v.submittedAt.toISOString(),
        late: false,
        link: `/review/lab/${v.labSubmission.id}`,
      })),
    ];
    return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
  }

  async classOverview(
    userId: string,
    institutionId: string,
    courseId: string,
  ): Promise<ClassOverview> {
    const { staff, c } = await this.data(userId, institutionId, courseId);
    const course = c.course(courseId);
    const [team, announcements] = await Promise.all([
      this.prisma.courseStaff.findMany({
        where: { courseId },
        include: { user: { select: { id: true, fullName: true } } },
        orderBy: { role: 'asc' },
      }),
      this.prisma.announcement.findMany({
        where: { courseId },
        orderBy: { publishedAt: 'desc' },
        take: 5,
        include: { author: { select: { id: true, fullName: true } } },
      }),
    ]);
    const roster = c.roster(courseId);
    const att = c.classAttendance(courseId);
    const due = roster.reduce((n, r) => n + r.assignments.due, 0);
    const submittedDue = roster.reduce(
      (n, r) => n + Math.min(r.assignments.submitted, r.assignments.due),
      0,
    );
    const labTotal = roster.reduce((n, r) => n + r.lab.total, 0);
    const labVerified = roster.reduce((n, r) => n + r.lab.verified, 0);
    return {
      course: {
        ...courseRef(course),
        status: course.status,
        description: course.description,
        semester: course.semester.label,
        semesterId: course.semesterId,
        department: course.department.name,
        departmentId: course.departmentId,
        kind: course.assessment,
        credits: course.credits,
      },
      role: staff.get(courseId)!,
      staff: team.map((s) => ({ ...s.user, role: s.role })),
      students: roster.length,
      stats: {
        attendancePct: att.pct,
        sessionsTaken: att.taken,
        assignmentPct: due ? Math.round((submittedDue / due) * 100) : null,
        labVerifiedPct: labTotal ? Math.round((labVerified / labTotal) * 100) : null,
        toReview: c.toReview(courseId),
        atRisk: roster.filter((r) => r.risk.length).length,
      },
      upcoming: c.d.sessions
        .filter((s) => s.courseId === courseId && s.endsAt >= c.now)
        .slice(0, 5)
        .map((s) => c.sessionItem(s)),
      announcements: announcements.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        publishedAt: a.publishedAt.toISOString(),
        editedAt: a.editedAt?.toISOString() ?? null,
        author: a.author,
        course: courseRef(course),
      })),
      threshold: c.threshold,
    };
  }

  async roster(userId: string, institutionId: string, courseId: string): Promise<ClassRoster> {
    const { c } = await this.data(userId, institutionId, courseId);
    return { threshold: c.threshold, rows: c.roster(courseId) };
  }

  /** Every student across the caller's classes, most in need of attention first. */
  async students(userId: string, institutionId: string): Promise<TeacherStudentRow[]> {
    const { staff, c } = await this.data(userId, institutionId);
    const rows = new Map<string, TeacherStudentRow>();
    for (const courseId of staff.keys()) {
      const course = courseRef(c.course(courseId));
      for (const r of c.roster(courseId)) {
        const row = rows.get(r.student.id) ?? {
          student: r.student,
          classes: [],
          attendancePct: null,
          missed: 0,
          risk: [] as RiskFlag[],
        };
        row.classes.push({ course, pct: r.attendance.pct, risk: r.risk });
        row.missed += c.missed(r.student.id, courseId);
        for (const f of r.risk) if (!row.risk.includes(f)) row.risk.push(f);
        rows.set(r.student.id, row);
      }
    }
    for (const row of rows.values()) row.attendancePct = c.attendance(row.student.id).pct;
    return [...rows.values()].sort(
      (a, b) =>
        b.risk.length - a.risk.length ||
        (a.attendancePct ?? 101) - (b.attendancePct ?? 101) ||
        a.student.fullName.localeCompare(b.student.fullName),
    );
  }

  async schedule(
    userId: string,
    institutionId: string,
    from: Date,
    to: Date,
  ): Promise<TeacherSchedule> {
    const { c } = await this.data(userId, institutionId);
    return {
      sessions: c.d.sessions
        .filter((s) => s.startsAt >= from && s.startsAt < to)
        .map((s) => c.sessionItem(s)),
      deadlines: c.deadlines(from, to),
    };
  }

  async gradebook(userId: string, institutionId: string): Promise<GradebookClass[]> {
    const { staff, c } = await this.data(userId, institutionId);
    const ids = [...staff.keys()];
    const marks = await this.prisma.assessmentMark.findMany({
      where: { courseId: { in: ids } },
      select: { courseId: true, studentId: true, component: true, updatedAt: true },
    });
    return c.d.courses.map((course) => {
      const scheme = ASSESSMENT_SCHEMES[course.assessment];
      const entered = new Set(
        scheme.components.filter((k) => k.source === 'entered').map((k) => k.key),
      );
      const students = new Set(c.students(course.id).map((s) => s.id));
      const mine = marks.filter((m) => m.courseId === course.id);
      const counted = mine.filter((m) => entered.has(m.component) && students.has(m.studentId));
      const last = mine.reduce<Date | null>(
        (t, m) => (!t || m.updatedAt > t ? m.updatedAt : t),
        null,
      );
      const roster = c.roster(course.id);
      return {
        course: { ...courseRef(course), semester: course.semester.label, kind: course.assessment },
        role: staff.get(course.id)!,
        students: students.size,
        marksEntered: counted.length,
        marksExpected: students.size * entered.size,
        updatedAt: last?.toISOString() ?? null,
        toRelease: c.toRelease(course.id),
        assignments: c.d.assignments.filter((a) => a.courseId === course.id).length,
        labVerified: roster.reduce((n, r) => n + r.lab.verified, 0),
        labTotal: roster.reduce((n, r) => n + r.lab.total, 0),
      };
    });
  }
}
