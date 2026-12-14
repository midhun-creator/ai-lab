import { ASSESSMENT_SCHEMES, computeMarks } from '@ailab/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * Internal assessment: theory courses total 50, practical courses 75. Teachers of the course
 * enter marks for the class; a student sees only their own. Averages, the attendance mark and
 * the total are worked out, never typed.
 */

const THEORY = ASSESSMENT_SCHEMES.THEORY;
const PRACTICAL = ASSESSMENT_SCHEMES.PRACTICAL;
const none = { attended: 0, held: 0 };

describe('the schemes', () => {
  it('add up to 50 for theory and 75 for practical', () => {
    for (const s of [THEORY, PRACTICAL]) {
      const counted = s.components.filter((c) => c.counts).reduce((t, c) => t + c.max, 0);
      expect(counted).toBe(s.total);
    }
    expect(THEORY.total).toBe(50);
    expect(PRACTICAL.total).toBe(75);
  });

  it('gives full marks a full total', () => {
    for (const s of [THEORY, PRACTICAL]) {
      const full = Object.fromEntries(s.components.map((c) => [c.key, c.max]));
      expect(computeMarks(s, full, none).total).toBe(s.total);
    }
  });
});

describe('computeMarks', () => {
  it('averages the two tests and rounds only the total, upwards', () => {
    const m = computeMarks(
      THEORY,
      { test1: 15.5, test2: 12, assignment1: 8, assignment2: 7.5 },
      { attended: 2, held: 3 },
    );
    expect(m.values.testAvg).toBe(13.75);
    expect(m.values.attendance).toBe(6.67); // 2/3 of 10
    expect(m.attendancePct).toBe(67);
    expect(m.attendanceSource).toBe('register');
    expect(m.subtotal).toBe(35.92); // 13.75 + 8 + 7.5 + 6.67
    expect(m.total).toBe(36);
    expect(m.complete).toBe(true);
  });

  it('never rounds a whole total up because of float noise', () => {
    // 0.1 + 0.2 style sums: 7.5 + 37.5 + 15 + 15 = 75 exactly
    const m = computeMarks(
      PRACTICAL,
      { labExam1: 15, labExam2: 15, openEnded: 7.5, labWork: 37.5, attendance: 15 },
      none,
    );
    expect(m.total).toBe(75);
  });

  it("leaves the average pending until both marks are in, and doesn't count the raw tests", () => {
    const m = computeMarks(THEORY, { test1: 18, assignment1: 9 }, none);
    expect(m.values.testAvg).toBeNull();
    expect(m.values.attendance).toBeNull(); // no register taken yet
    expect(m.total).toBe(9);
    expect(m.complete).toBe(false);
  });

  it("uses the teacher's attendance mark over the register", () => {
    const m = computeMarks(PRACTICAL, { labWork: 30, attendance: 12 }, { attended: 1, held: 4 });
    expect(m.values.attendance).toBe(12);
    expect(m.attendanceSource).toBe('teacher');
  });

  it('shows no total while only attendance is known', () => {
    expect(computeMarks(THEORY, {}, { attended: 3, held: 3 }).total).toBeNull();
  });
});

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

let teacherToken: string;
let otherTeacherToken: string;
let studentToken: string;
let classmateToken: string;
let theoryId: string;
let practicalId: string;
let studentId: string;
let classmateId: string;
let outsiderId: string;

const DAY = 864e5;
const day = (d: number) => new Date(Date.now() + d * DAY);

async function login(username: string) {
  const res = await http()
    .post('/v1/auth/login')
    .send({ identifier: username, password: TEST_PASSWORD });
  return res.body.accessToken as string;
}
const as = (token: string) => ({
  get: (path: string) => http().get(`/v1${path}`).set('authorization', `Bearer ${token}`),
  put: (path: string) => http().put(`/v1${path}`).set('authorization', `Bearer ${token}`),
});

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  const fx = await makeInstitution(prisma);
  const year = await prisma.academicYear.create({
    data: {
      institutionId: fx.institution.id,
      label: `2026-${randomUUID().slice(0, 4)}`,
      startsOn: day(-200),
      endsOn: day(160),
    },
  });
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      number: 5,
      label: 'Semester 5',
      startsOn: day(-60),
      endsOn: day(60),
    },
  });
  const [student, classmate, outsider, teacher, otherTeacher] = await Promise.all([
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'TEACHER' }),
  ]);
  [studentId, classmateId, outsiderId] = [student.id, classmate.id, outsider.id];
  for (const [s, reg] of [
    [student, '24X10'],
    [classmate, '24X2'],
    [outsider, '24X99'],
  ] as const) {
    await prisma.studentProfile.create({
      data: { userId: s.id, registrationNo: reg, institutionId: fx.institution.id },
    });
  }
  const course = (code: string, assessment: 'THEORY' | 'PRACTICAL') =>
    prisma.course.create({
      data: {
        institutionId: fx.institution.id,
        departmentId: fx.department.id,
        semesterId: sem.id,
        code,
        title: code,
        assessment,
        status: 'PUBLISHED',
        enrolments: { create: [{ userId: student.id }, { userId: classmate.id }] },
        staff: { create: { userId: teacher.id } },
      },
    });
  theoryId = (await course('TH1', 'THEORY')).id;
  practicalId = (await course('PR1', 'PRACTICAL')).id;

  // Three registers taken in the theory course: present, late, absent → 2 of 3 attended.
  for (const status of ['PRESENT', 'LATE', 'ABSENT'] as const) {
    await prisma.classSession.create({
      data: {
        courseId: theoryId,
        kind: 'LECTURE',
        startsAt: day(-3),
        endsAt: day(-3),
        takenAt: day(-3),
        marks: { create: { studentId: student.id, status } },
      },
    });
  }

  [teacherToken, otherTeacherToken, studentToken, classmateToken] = await Promise.all([
    login(teacher.username),
    login(otherTeacher.username),
    login(student.username),
    login(classmate.username),
  ]);
});
afterAll(async () => {
  await app?.close();
});

describe('teachers', () => {
  it('list the courses they teach with their type', async () => {
    const res = await as(teacherToken).get('/teacher/courses');
    expect(res.status).toBe(200);
    expect(res.body.map((c: { code: string; kind: string }) => [c.code, c.kind])).toEqual([
      ['PR1', 'PRACTICAL'],
      ['TH1', 'THEORY'],
    ]);
    expect(res.body[0].studentCount).toBe(2);
  });

  it('see the whole class in register-number order, with attendance from the register', async () => {
    const res = await as(teacherToken).get(`/teacher/courses/${theoryId}/marks`);
    expect(res.status).toBe(200);
    expect(res.body.kind).toBe('THEORY');
    expect(res.body.rows.map((r: { registrationNo: string }) => r.registrationNo)).toEqual([
      '24X2',
      '24X10',
    ]);
    const mine = res.body.rows.find((r: { studentId: string }) => r.studentId === studentId);
    expect(mine.attendance).toEqual({ attended: 2, held: 3 });
  });

  it('save marks, and clearing one removes it', async () => {
    const res = await as(teacherToken)
      .put(`/teacher/courses/${theoryId}/marks`)
      .send({
        marks: [
          { studentId, component: 'test1', value: 15.5 },
          { studentId, component: 'test2', value: 12 },
          { studentId, component: 'assignment1', value: 8 },
          { studentId, component: 'attendance', value: 9 },
          { studentId: classmateId, component: 'test1', value: 20 },
        ],
      });
    expect(res.status).toBe(200);
    const mine = res.body.rows.find((r: { studentId: string }) => r.studentId === studentId);
    expect(mine.entries).toEqual({ test1: 15.5, test2: 12, assignment1: 8, attendance: 9 });
    expect(res.body.updatedAt).toEqual(expect.any(String));

    const cleared = await as(teacherToken)
      .put(`/teacher/courses/${theoryId}/marks`)
      .send({ marks: [{ studentId, component: 'attendance', value: null }] });
    const after = cleared.body.rows.find((r: { studentId: string }) => r.studentId === studentId);
    expect(after.entries.attendance).toBeUndefined();

    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'marks.updated', entityId: theoryId },
    });
    expect(audit).not.toBeNull();
  });

  it('cannot type a mark over its maximum, a third of a mark, or a calculated column', async () => {
    const res = await as(teacherToken)
      .put(`/teacher/courses/${practicalId}/marks`)
      .send({
        marks: [
          { studentId, component: 'openEnded', value: 8 },
          { studentId, component: 'labWork', value: 20.3 },
          { studentId, component: 'labExamAvg', value: 10 },
          { studentId, component: 'test1', value: 10 },
        ],
      });
    expect(res.status).toBe(422);
    expect(res.body.errors.map((e: { path: string }) => e.path)).toEqual([
      'marks.0',
      'marks.1',
      'marks.2',
      'marks.3',
    ]);
    expect(res.body.errors[0].message).toBe('Open-ended is out of 7.5, in whole or half marks.');
    expect(await prisma.assessmentMark.count({ where: { courseId: practicalId } })).toBe(0);
  });

  it('cannot enter marks for a student outside the course', async () => {
    const res = await as(teacherToken)
      .put(`/teacher/courses/${practicalId}/marks`)
      .send({ marks: [{ studentId: outsiderId, component: 'labWork', value: 30 }] });
    expect(res.status).toBe(422);
  });

  it("cannot see or change another teacher's course", async () => {
    expect((await as(otherTeacherToken).get(`/teacher/courses/${theoryId}/marks`)).status).toBe(
      403,
    );
    const res = await as(otherTeacherToken)
      .put(`/teacher/courses/${theoryId}/marks`)
      .send({ marks: [{ studentId, component: 'test1', value: 1 }] });
    expect(res.status).toBe(403);
  });
});

describe('students', () => {
  it('see only their own marks', async () => {
    const res = await as(studentToken).get(`/student/courses/${theoryId}/marks`);
    expect(res.status).toBe(200);
    expect(res.body.kind).toBe('THEORY');
    expect(res.body.row.studentId).toBe(studentId);
    expect(res.body.row.entries).toEqual({ test1: 15.5, test2: 12, assignment1: 8 });
    expect(res.body.row.attendance).toEqual({ attended: 2, held: 3 });
    expect(res.body).not.toHaveProperty('rows');

    const other = await as(classmateToken).get(`/student/courses/${theoryId}/marks`);
    expect(other.body.row.entries).toEqual({ test1: 20 });
  });

  it("can't open the class table or enter marks", async () => {
    expect((await as(studentToken).get(`/teacher/courses/${theoryId}/marks`)).status).toBe(403);
    const res = await as(studentToken)
      .put(`/teacher/courses/${theoryId}/marks`)
      .send({ marks: [{ studentId, component: 'test1', value: 20 }] });
    expect(res.status).toBe(403);
  });

  it("get a 404 for a course they aren't in", async () => {
    const outsider = await prisma.user.findUniqueOrThrow({ where: { id: outsiderId } });
    const token = await login(outsider.username);
    expect((await as(token).get(`/student/courses/${theoryId}/marks`)).status).toBe(404);
  });
});
