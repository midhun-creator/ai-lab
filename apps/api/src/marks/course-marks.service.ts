import { Injectable } from '@nestjs/common';
import {
  ASSESSMENT_SCHEMES,
  type CourseMarks,
  type CourseMarksRow,
  editableComponents,
  type FieldError,
  formatMark,
  isValidMark,
  type SaveMarksRequest,
  type StudentCourseMarks,
  type TeacherCourseItem,
  type Tint,
} from '@ailab/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Internal-assessment marks for a course. Only typed marks are stored; averages, the attendance
 * mark and totals are worked out from them with the shared `computeMarks`, so nothing derived
 * can drift out of date. Teachers of the course see and edit the whole class; a student sees
 * only their own row.
 */
@Injectable()
export class CourseMarksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The courses a teacher teaches, for the course list. */
  async teacherCourses(userId: string): Promise<TeacherCourseItem[]> {
    const staff = await this.prisma.courseStaff.findMany({
      where: { userId, course: { status: { not: 'ARCHIVED' } } },
      include: {
        course: {
          include: {
            semester: true,
            _count: { select: { enrolments: { where: { status: 'ACTIVE' } } } },
          },
        },
      },
      orderBy: { course: { code: 'asc' } },
    });
    return staff.map(({ course: c }) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      tint: c.tint as Tint,
      semester: c.semester.label,
      kind: c.assessment,
      studentCount: c._count.enrolments,
    }));
  }

  async forTeacher(userId: string, courseId: string): Promise<CourseMarks> {
    await this.assertStaff(userId, courseId);
    return this.classTable(courseId);
  }

  async forStudent(userId: string, courseId: string): Promise<StudentCourseMarks> {
    const enrolled = await this.prisma.courseEnrolment.findFirst({
      where: { userId, courseId, status: 'ACTIVE', course: { status: 'PUBLISHED' } },
    });
    if (!enrolled) throw AppError.notFound('Course');
    const t = await this.classTable(courseId, userId);
    const row = t.rows[0];
    if (!row) throw AppError.notFound('Course');
    return { kind: t.kind, row, updatedAt: t.updatedAt };
  }

  async save(
    p: Principal,
    courseId: string,
    body: SaveMarksRequest,
    meta: RequestMeta,
  ): Promise<CourseMarks> {
    const course = await this.assertStaff(p.userId, courseId);
    const scheme = ASSESSMENT_SCHEMES[course.assessment];
    const editable = new Map(editableComponents(scheme).map((c) => [c.key, c]));
    const enrolled = new Set(
      (
        await this.prisma.courseEnrolment.findMany({
          where: { courseId, status: 'ACTIVE' },
          select: { userId: true },
        })
      ).map((e) => e.userId),
    );

    const errors: FieldError[] = [];
    body.marks.forEach((m, i) => {
      const c = editable.get(m.component);
      const path = `marks.${i}`;
      if (!c)
        errors.push({
          path,
          code: 'invalid',
          message: `${m.component} isn't a mark you can enter here.`,
        });
      else if (!enrolled.has(m.studentId))
        errors.push({ path, code: 'invalid', message: 'This student is not in the course.' });
      else if (m.value != null && !isValidMark(m.value, c.max))
        errors.push({
          path,
          code: 'out_of_range',
          message: `${c.label} is out of ${formatMark(c.max)}, in whole or half marks.`,
        });
    });
    if (errors.length) throw AppError.validation(errors);

    await this.prisma.$transaction(async (tx) => {
      for (const m of body.marks) {
        const id = { courseId, studentId: m.studentId, component: m.component };
        if (m.value == null) {
          await tx.assessmentMark.deleteMany({ where: id });
        } else {
          await tx.assessmentMark.upsert({
            where: { courseId_studentId_component: id },
            create: { ...id, marks: m.value, updatedById: p.userId },
            update: { marks: m.value, updatedById: p.userId },
          });
        }
      }
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'marks.updated',
          entityType: 'course',
          entityId: courseId,
          after: {
            changes: body.marks.length,
            components: [...new Set(body.marks.map((m) => m.component))],
          },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return this.classTable(courseId);
  }

  private async assertStaff(userId: string, courseId: string) {
    const staff = await this.prisma.courseStaff.findFirst({
      where: { userId, courseId },
      include: { course: true },
    });
    if (!staff) throw AppError.forbidden("You don't teach this course.");
    return staff.course;
  }

  /** The class (or one student of it), in register-number order. */
  private async classTable(courseId: string, onlyStudent?: string): Promise<CourseMarks> {
    const course = await this.prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      include: { semester: true, department: true },
    });
    const student = onlyStudent ? { studentId: onlyStudent } : {};
    const [enrolments, marks, attendance] = await Promise.all([
      this.prisma.courseEnrolment.findMany({
        where: { courseId, status: 'ACTIVE', ...(onlyStudent ? { userId: onlyStudent } : {}) },
        include: { user: { include: { studentProfile: true } } },
      }),
      this.prisma.assessmentMark.findMany({ where: { courseId, ...student } }),
      // Same rule as the attendance page: present and late count as attended; excused is left out.
      this.prisma.attendanceMark.groupBy({
        by: ['studentId', 'status'],
        where: {
          ...student,
          status: { in: ['PRESENT', 'LATE', 'ABSENT'] },
          session: { courseId, takenAt: { not: null } },
        },
        _count: { _all: true },
      }),
    ]);

    const rows = new Map<string, CourseMarksRow>();
    for (const e of enrolments) {
      rows.set(e.userId, {
        studentId: e.userId,
        registrationNo: e.user.studentProfile?.registrationNo ?? '',
        fullName: e.user.fullName,
        entries: {},
        attendance: { attended: 0, held: 0 },
      });
    }
    let updatedAt: Date | null = null;
    for (const m of marks) {
      const r = rows.get(m.studentId);
      if (!r) continue;
      r.entries[m.component] = Number(m.marks);
      if (!updatedAt || m.updatedAt > updatedAt) updatedAt = m.updatedAt;
    }
    for (const a of attendance) {
      const r = rows.get(a.studentId);
      if (!r) continue;
      r.attendance.held += a._count._all;
      if (a.status !== 'ABSENT') r.attendance.attended += a._count._all;
    }

    return {
      course: {
        id: course.id,
        code: course.code,
        title: course.title,
        description: course.description,
        tint: course.tint as Tint,
        semester: course.semester.label,
        department: course.department.name,
      },
      kind: course.assessment,
      rows: [...rows.values()].sort((a, b) =>
        a.registrationNo.localeCompare(b.registrationNo, undefined, { numeric: true }),
      ),
      updatedAt: updatedAt?.toISOString() ?? null,
    };
  }
}
