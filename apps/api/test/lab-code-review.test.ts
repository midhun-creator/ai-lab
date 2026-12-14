import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * The lab flow is Code → Code review → Verified. There is no written record: the student
 * submits code that passed its tests, the teacher reviews that exact version, and either
 * verifies it or asks for a correction.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

let token: string;
let studentId: string;
let teacherId: string;
let expId: string;

const DAY = 864e5;
const day = (d: number) => new Date(Date.now() + d * DAY);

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
      number: 6,
      label: 'Semester 6',
      startsOn: day(-60),
      endsOn: day(60),
    },
  });
  const student = await fx.makeUser({ role: 'STUDENT' });
  const teacher = await fx.makeUser({ role: 'TEACHER' });
  studentId = student.id;
  teacherId = teacher.id;
  await prisma.studentProfile.create({
    data: {
      userId: student.id,
      registrationNo: randomUUID().slice(0, 8),
      institutionId: fx.institution.id,
    },
  });
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'PY1',
      title: 'Python',
      status: 'PUBLISHED',
      enrolments: { create: { userId: student.id } },
      staff: { create: { userId: teacher.id } },
    },
  });
  const section = await prisma.courseSection.create({
    data: { courseId: course.id, title: 'Basics', position: 1, status: 'PUBLISHED' },
  });
  const activity = await prisma.activity.create({
    data: {
      courseId: course.id,
      sectionId: section.id,
      type: 'EXPERIMENT',
      title: 'Fibonacci series',
      position: 1,
      status: 'PUBLISHED',
      experiment: {
        create: {
          number: 1,
          aim: 'Print the series',
          theory: '',
          algorithm: '',
          expectedOutput: '0 1 1 2',
          dueAt: day(7),
          maxMarks: 10,
        },
      },
    },
  });
  expId = activity.id;

  const res = await http()
    .post('/v1/auth/login')
    .send({ identifier: student.username, password: TEST_PASSWORD });
  token = res.body.accessToken;
});
afterAll(async () => {
  await app?.close();
});

const as = (method: 'get' | 'put' | 'post', path: string) =>
  http()[method](`/v1/student${path}`).set('authorization', `Bearer ${token}`);
const detail = async () => (await as('get', `/experiments/${expId}`)).body;
/** Stands in for the execution gateway: the last run passed the visible tests. */
const passRun = () =>
  prisma.codeWork.update({
    where: { experimentId_studentId: { experimentId: expId, studentId } },
    data: { status: 'PASSED' },
  });

describe('lab code review', () => {
  it('starts at the code step with nothing to review', async () => {
    await as('put', `/experiments/${expId}/code`).send({ code: 'print(0)' }).expect(200);
    const e = await detail();
    expect(e.review).toMatchObject({ status: 'NOT_STARTED', editable: true, versionNo: 0 });
    expect(e).not.toHaveProperty('record');
  });

  it('refuses code whose last run has not passed', async () => {
    const res = await as('post', `/experiments/${expId}/code/submit`);
    expect(res.status).toBe(412);
  });

  it('submits passing code as version 1 and tells the teacher', async () => {
    await passRun();
    const res = await as('post', `/experiments/${expId}/code/submit`);
    expect(res.status).toBe(200);
    expect(res.body.versionNo).toBe(1);

    const e = await detail();
    expect(e.review).toMatchObject({ status: 'SUBMITTED', editable: false, versionNo: 1 });
    expect(e.review.versions).toEqual([
      { versionNo: 1, submittedAt: expect.any(String), code: 'print(0)' },
    ]);
    const note = await prisma.notification.findFirst({
      where: { userId: teacherId, type: 'lab_code_submitted' },
    });
    expect(note?.title).toBe('Code submitted: Fibonacci series');

    const labs = (await as('get', '/labs')).body;
    expect(labs[0]).toMatchObject({ id: expId, status: 'SUBMITTED' });
    expect(labs[0]).not.toHaveProperty('recordStatus');
  });

  it('locks the code while it is in review', async () => {
    expect((await as('put', `/experiments/${expId}/code`).send({ code: 'x' })).status).toBe(409);
    expect((await as('post', `/experiments/${expId}/code/submit`)).status).toBe(409);
  });

  it('after a correction, changed code needs a new passing run, then becomes version 2', async () => {
    const lab = await prisma.labSubmission.findUniqueOrThrow({
      where: { experimentId_studentId: { experimentId: expId, studentId } },
      include: { versions: true },
    });
    await prisma.labReview.create({
      data: {
        labSubmissionId: lab.id,
        versionId: lab.versions[0]!.id,
        reviewerId: teacherId,
        decision: 'CORRECTION',
        comment: 'Print the whole series.',
      },
    });
    await prisma.labSubmission.update({
      where: { id: lab.id },
      data: { status: 'CORRECTION_REQUESTED' },
    });

    const e = await detail();
    expect(e.review).toMatchObject({ status: 'CORRECTION_REQUESTED', editable: true });
    expect(e.review.reviews[0]).toMatchObject({ decision: 'CORRECTION', versionNo: 1 });

    await as('put', `/experiments/${expId}/code`).send({ code: 'print(0, 1, 1, 2)' }).expect(200);
    expect((await as('post', `/experiments/${expId}/code/submit`)).status).toBe(412);

    await passRun();
    const res = await as('post', `/experiments/${expId}/code/submit`);
    expect(res.body.versionNo).toBe(2);
    expect((await detail()).review.versions.map((v: { code: string }) => v.code)).toEqual([
      'print(0)',
      'print(0, 1, 1, 2)',
    ]);
  });

  it('keeps verified code locked and counts it', async () => {
    await prisma.labSubmission.update({
      where: { experimentId_studentId: { experimentId: expId, studentId } },
      data: { status: 'VERIFIED', marks: 9, verifiedAt: new Date() },
    });
    expect((await as('put', `/experiments/${expId}/code`).send({ code: 'y' })).status).toBe(409);
    const e = await detail();
    expect(e.review).toMatchObject({ status: 'VERIFIED', editable: false, marks: 9 });
  });

  it('no longer has record endpoints', async () => {
    const fields = { theory: 'a', algorithm: 'b', observedOutput: 'c' };
    expect((await as('put', `/experiments/${expId}/record`).send(fields)).status).toBe(404);
    expect((await as('post', `/experiments/${expId}/record/submit`).send(fields)).status).toBe(404);
  });
});
