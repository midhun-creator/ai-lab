import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * The teacher's review queue: grade (hidden) → release, or return for changes; lab code is
 * verified with marks or sent back for a correction. Assistants grade and review; releasing
 * and verifying is for the course teacher.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

const tokens: Record<'teacher' | 'assistant' | 'outsider' | 'student', string> = {
  teacher: '',
  assistant: '',
  outsider: '',
  student: '',
};
let studentId: string;
let courseId: string;
let sectionId: string;
let expId: string;

const DAY = 864e5;
const day = (d: number) => new Date(Date.now() + d * DAY);

async function login(username: string) {
  const res = await http()
    .post('/v1/auth/login')
    .send({ identifier: username, password: TEST_PASSWORD });
  return res.body.accessToken as string;
}

const as = (who: keyof typeof tokens) => ({
  get: (path: string) => http().get(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`),
  post: (path: string) => http().post(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`),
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
  const [student, teacher, assistant, outsider] = await Promise.all([
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'TEACHER' }),
  ]);
  studentId = student.id;
  await prisma.studentProfile.create({
    data: { userId: student.id, registrationNo: 'R-101', institutionId: fx.institution.id },
  });
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'OS1',
      title: 'Operating Systems',
      status: 'PUBLISHED',
      enrolments: { create: { userId: student.id } },
      staff: {
        create: [
          { userId: teacher.id, role: 'TEACHER' },
          { userId: assistant.id, role: 'ASSISTANT' },
        ],
      },
    },
  });
  courseId = course.id;
  sectionId = (
    await prisma.courseSection.create({
      data: { courseId, title: 'Processes', position: 1, status: 'PUBLISHED' },
    })
  ).id;
  expId = (
    await prisma.activity.create({
      data: {
        courseId,
        sectionId,
        type: 'EXPERIMENT',
        title: 'Round robin',
        position: 9,
        status: 'PUBLISHED',
        experiment: {
          create: {
            number: 3,
            aim: 'Simulate round robin',
            theory: '',
            algorithm: '',
            expectedOutput: 'P1 P2 P1',
            dueAt: day(7),
            maxMarks: 10,
          },
        },
      },
    })
  ).id;
  [tokens.student, tokens.teacher, tokens.assistant, tokens.outsider] = await Promise.all([
    login(student.username),
    login(teacher.username),
    login(assistant.username),
    login(outsider.username),
  ]);
});
afterAll(async () => {
  await app?.close();
});

async function newAssignment(title: string) {
  const res = await as('teacher')
    .post('/teacher/assignments')
    .send({
      courseId,
      sectionId,
      title,
      dueAt: day(3).toISOString(),
      maxMarks: 20,
      questions: { kind: 'TEXT', text: 'Explain scheduling.' },
    });
  expect(res.status).toBe(201);
  const id = res.body.id as string;
  await as('student')
    .post(`/student/assignments/${id}/submit`)
    .send({ body: 'My answer' })
    .expect(200);
  const sub = await prisma.submission.findFirstOrThrow({ where: { assignmentId: id } });
  return { id, subId: sub.id };
}
const studentView = async (id: string) =>
  (await as('student').get(`/student/assignments/${id}`)).body;
const notes = (type: string) => prisma.notification.count({ where: { userId: studentId, type } });

describe('reviewing assignments', () => {
  it('lists submissions waiting for a grade, only for the course staff', async () => {
    const { subId } = await newAssignment('Scheduling');
    const q = (await as('teacher').get('/teacher/review')).body;
    expect(q.canRelease).toBe(true);
    expect(q.assignments.find((x: { id: string }) => x.id === subId)).toMatchObject({
      kind: 'ASSIGNMENT',
      status: 'SUBMITTED',
      versionNo: 1,
      student: { registrationNo: 'R-101' },
      assignment: { maxMarks: 20 },
      score: null,
    });
    expect((await as('assistant').get('/teacher/review')).body.canRelease).toBe(false);
    expect((await as('outsider').get('/teacher/review')).body.assignments).toEqual([]);
    expect((await as('outsider').get(`/teacher/review/submissions/${subId}`)).status).toBe(404);
    expect((await as('student').get('/teacher/review')).status).toBe(403);
  });

  it('keeps a grade hidden until it is released', async () => {
    const { id, subId } = await newAssignment('Paging');
    expect(
      (await as('teacher').post(`/teacher/review/submissions/${subId}/grade`).send({ score: 21 }))
        .status,
    ).toBe(422);
    expect(
      (await as('teacher').post(`/teacher/review/submissions/${subId}/grade`).send({ score: 7.25 }))
        .status,
    ).toBe(422);

    const graded = await as('assistant')
      .post(`/teacher/review/submissions/${subId}/grade`)
      .send({ score: 16.5, feedback: 'Good diagrams.' });
    expect(graded.body).toEqual({ status: 'GRADED' });
    let s = await studentView(id);
    expect(s).toMatchObject({ state: 'SUBMITTED', feedback: null });

    // Waiting to be released, for the course teacher only.
    const q = (await as('teacher').get('/teacher/review')).body;
    expect(q.toRelease.find((r: { assignmentId: string }) => r.assignmentId === id)).toMatchObject({
      count: 1,
    });
    expect(q.assignments.find((x: { id: string }) => x.id === subId).score).toBe(16.5);
    expect(
      (
        await as('assistant')
          .post('/teacher/review/release')
          .send({ submissionIds: [subId] })
      ).status,
    ).toBe(403);

    const before = await notes('marks');
    const rel = await as('teacher')
      .post('/teacher/review/release')
      .send({ submissionIds: [subId] });
    expect(rel.body).toEqual({ released: 1 });
    s = await studentView(id);
    expect(s).toMatchObject({
      state: 'RELEASED',
      feedback: { score: 16.5, feedback: 'Good diagrams.' },
    });
    expect(await notes('marks')).toBe(before + 1);
    // Releasing again does nothing.
    expect(
      (
        await as('teacher')
          .post('/teacher/review/release')
          .send({ submissionIds: [subId] })
      ).body,
    ).toEqual({ released: 0 });
  });

  it('lets only the course teacher grade and release in one step', async () => {
    const { id, subId } = await newAssignment('Deadlocks');
    expect(
      (
        await as('assistant')
          .post(`/teacher/review/submissions/${subId}/grade`)
          .send({ score: 10, release: true })
      ).status,
    ).toBe(403);
    await as('teacher')
      .post(`/teacher/review/submissions/${subId}/grade`)
      .send({ score: 18, release: true })
      .expect(200);
    expect((await studentView(id)).feedback.score).toBe(18);
    const detail = (await as('teacher').get(`/teacher/review/submissions/${subId}`)).body;
    expect(detail).toMatchObject({ status: 'RELEASED', canRelease: true });
    expect(detail.reviews[0]).toMatchObject({ action: 'GRADE', score: 18, versionNo: 1 });
    expect(detail.reviews[0].releasedAt).toEqual(expect.any(String));
  });

  it('returns work with a reason, and the student can submit again', async () => {
    const { id, subId } = await newAssignment('Threads');
    expect(
      (
        await as('teacher')
          .post(`/teacher/review/submissions/${subId}/return`)
          .send({ feedback: ' ' })
      ).status,
    ).toBe(422);
    const before = await notes('feedback');
    await as('assistant')
      .post(`/teacher/review/submissions/${subId}/return`)
      .send({ feedback: 'Add the thread diagram.' })
      .expect(200);
    expect(await notes('feedback')).toBe(before + 1);
    let s = await studentView(id);
    // One attempt only, but a returned piece of work can be sent again.
    expect(s).toMatchObject({
      state: 'RETURNED',
      canSubmit: true,
      feedback: { score: null, feedback: 'Add the thread diagram.' },
    });
    expect(
      (
        await as('teacher')
          .post(`/teacher/review/submissions/${subId}/return`)
          .send({ feedback: 'x' })
      ).status,
    ).toBe(409);

    await as('student')
      .post(`/student/assignments/${id}/submit`)
      .send({ body: 'With diagram' })
      .expect(200);
    s = await studentView(id);
    expect(s).toMatchObject({ state: 'SUBMITTED', feedback: null });
    const q = (await as('teacher').get('/teacher/review')).body;
    expect(q.assignments.find((x: { id: string }) => x.id === subId)).toMatchObject({
      status: 'SUBMITTED',
      versionNo: 2,
    });
  });
});

describe('reviewing lab code', () => {
  let labId: string;
  beforeAll(async () => {
    const lab = await prisma.labSubmission.create({
      data: {
        experimentId: expId,
        studentId,
        status: 'SUBMITTED',
        currentVersionNo: 1,
        versions: { create: { versionNo: 1, code: 'print("P1 P2")' } },
      },
    });
    labId = lab.id;
  });

  it('shows submitted code in the queue and its detail', async () => {
    const q = (await as('assistant').get('/teacher/review')).body;
    expect(q.lab.find((x: { id: string }) => x.id === labId)).toMatchObject({
      kind: 'LAB',
      status: 'SUBMITTED',
      versionNo: 1,
      experiment: { number: 3, maxMarks: 10 },
    });
    const d = (await as('assistant').get(`/teacher/review/lab/${labId}`)).body;
    expect(d).toMatchObject({
      canVerify: false,
      versions: [{ versionNo: 1, code: 'print("P1 P2")' }],
    });
    expect((await as('outsider').get(`/teacher/review/lab/${labId}`)).status).toBe(404);
  });

  it('requests a correction against the version reviewed', async () => {
    expect(
      (await as('assistant').post(`/teacher/review/lab/${labId}/correction`).send({ comment: '' }))
        .status,
    ).toBe(422);
    const before = await notes('correction');
    await as('assistant')
      .post(`/teacher/review/lab/${labId}/correction`)
      .send({ comment: 'P1 should run again at the end.' })
      .expect(200);
    expect(await notes('correction')).toBe(before + 1);
    const e = (await as('student').get(`/student/experiments/${expId}`)).body;
    expect(e.review).toMatchObject({ status: 'CORRECTION_REQUESTED', editable: true });
    expect(e.review.reviews[0]).toMatchObject({ decision: 'CORRECTION', versionNo: 1 });
    // Nothing to act on until the student resubmits.
    expect(
      (await as('teacher').post(`/teacher/review/lab/${labId}/verify`).send({ marks: 8 })).status,
    ).toBe(409);
  });

  it('verifies the resubmitted version with marks, teacher only', async () => {
    await prisma.labSubmission.update({
      where: { id: labId },
      data: {
        status: 'SUBMITTED',
        currentVersionNo: 2,
        versions: { create: { versionNo: 2, code: 'print("P1 P2 P1")' } },
      },
    });
    expect(
      (await as('assistant').post(`/teacher/review/lab/${labId}/verify`).send({ marks: 8 })).status,
    ).toBe(403);
    expect(
      (await as('teacher').post(`/teacher/review/lab/${labId}/verify`).send({ marks: 11 })).status,
    ).toBe(422);
    await as('teacher')
      .post(`/teacher/review/lab/${labId}/verify`)
      .send({ marks: 9, comment: 'Clean.' })
      .expect(200);
    const e = (await as('student').get(`/student/experiments/${expId}`)).body;
    expect(e.review).toMatchObject({ status: 'VERIFIED', editable: false, marks: 9 });
    expect(e.review.reviews[0]).toMatchObject({ decision: 'VERIFY', versionNo: 2, marks: 9 });
    expect(await notes('verified')).toBeGreaterThan(0);
    expect(
      (await as('teacher').post(`/teacher/review/lab/${labId}/verify`).send({ marks: 9 })).status,
    ).toBe(409);
    expect((await as('teacher').get('/teacher/review')).body.lab).toEqual([]);
  });
});
