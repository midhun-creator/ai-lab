import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * Teachers set an assignment with typed questions or a question-paper PDF; students read
 * the questions and submit a PDF of their work. Files are stored privately and are served
 * only to the uploader, the course's staff and (for question papers) its students.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

let teacherToken: string;
let studentToken: string;
let outsiderToken: string;
let otherTeacherToken: string;
let courseId: string;
let sectionId: string;

const DAY = 864e5;
const day = (d: number) => new Date(Date.now() + d * DAY);
const pdf = (text = 'questions') => Buffer.from(`%PDF-1.4\n% ${text}\n%%EOF\n`);

async function login(username: string) {
  const res = await http()
    .post('/v1/auth/login')
    .send({ identifier: username, password: TEST_PASSWORD });
  return res.body.accessToken as string;
}

const upload = (token: string, purpose: string, body: Buffer, name = 'Paper 1.pdf') =>
  http()
    .post(`/v1/files?purpose=${purpose}`)
    .set('authorization', `Bearer ${token}`)
    .set('content-type', 'application/pdf')
    .set('x-file-name', encodeURIComponent(name))
    .send(body);

const as = (token: string) => ({
  get: (path: string) => http().get(`/v1${path}`).set('authorization', `Bearer ${token}`),
  post: (path: string) => http().post(`/v1${path}`).set('authorization', `Bearer ${token}`),
  delete: (path: string) => http().delete(`/v1${path}`).set('authorization', `Bearer ${token}`),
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
  const [student, outsider, teacher, otherTeacher] = await Promise.all([
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'TEACHER' }),
  ]);
  for (const s of [student, outsider]) {
    await prisma.studentProfile.create({
      data: {
        userId: s.id,
        registrationNo: randomUUID().slice(0, 8),
        institutionId: fx.institution.id,
      },
    });
  }
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'DS1',
      title: 'Data Structures',
      status: 'PUBLISHED',
      enrolments: { create: { userId: student.id } },
      staff: { create: { userId: teacher.id } },
    },
  });
  courseId = course.id;
  sectionId = (
    await prisma.courseSection.create({
      data: { courseId, title: 'Arrays', position: 1, status: 'PUBLISHED' },
    })
  ).id;
  [teacherToken, studentToken, outsiderToken, otherTeacherToken] = await Promise.all([
    login(teacher.username),
    login(student.username),
    login(outsider.username),
    login(otherTeacher.username),
  ]);
});
afterAll(async () => {
  await app?.close();
});

describe('uploading PDFs', () => {
  it('accepts a real PDF and keeps a clean file name', async () => {
    const res = await upload(teacherToken, 'question', pdf(), '../../etc/Unit 1 "paper"');
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      filename: 'Unit 1 paper.pdf',
      sizeBytes: pdf().length,
    });
  });

  it('rejects files that are not PDFs, whatever their type says', async () => {
    const res = await upload(teacherToken, 'question', Buffer.from('<html>not a pdf</html>'));
    expect(res.status).toBe(422);
    expect(res.body.detail).toBe('This file is not a PDF.');
  });

  it('rejects files over 10 MB', async () => {
    const big = Buffer.concat([pdf(), Buffer.alloc(10 * 1024 * 1024)]);
    const res = await upload(teacherToken, 'question', big);
    expect(res.status).toBe(413);
  });

  it('lets only teachers upload question papers and only students upload submissions', async () => {
    expect((await upload(studentToken, 'question', pdf())).status).toBe(403);
    expect((await upload(teacherToken, 'submission', pdf())).status).toBe(403);
  });
});

describe('setting an assignment', () => {
  const base = () => ({
    courseId,
    sectionId,
    title: 'Array operations',
    dueAt: day(3).toISOString(),
    maxMarks: 20,
  });

  it('creates one from typed questions and tells the students', async () => {
    const res = await as(teacherToken)
      .post('/teacher/assignments')
      .send({ ...base(), questions: { kind: 'TEXT', text: '1. Reverse an array.' } });
    expect(res.status).toBe(201);
    const a = (await as(studentToken).get(`/student/assignments/${res.body.id}`)).body;
    expect(a).toMatchObject({
      instructions: '1. Reverse an array.',
      questionFile: null,
      canSubmit: true,
    });
    const note = await prisma.notification.findFirst({
      where: { link: `/assignments/${res.body.id}` },
    });
    expect(note?.title).toBe('New assignment: Array operations');
  });

  it('refuses courses the teacher does not teach', async () => {
    const res = await as(otherTeacherToken)
      .post('/teacher/assignments')
      .send({ ...base(), questions: { kind: 'TEXT', text: 'Q1' } });
    expect(res.status).toBe(403);
  });

  it('creates one from a question-paper PDF that the class can read', async () => {
    const file = (await upload(teacherToken, 'question', pdf('paper'))).body;
    const res = await as(teacherToken)
      .post('/teacher/assignments')
      .send({
        ...base(),
        title: 'Stacks',
        questions: { kind: 'PDF', fileId: file.id, note: 'Answer any two.' },
      });
    expect(res.status).toBe(201);

    const a = (await as(studentToken).get(`/student/assignments/${res.body.id}`)).body;
    expect(a.questionFile).toEqual(file);
    expect(a.instructions).toBe('Answer any two.');

    const got = await as(studentToken).get(`/files/${file.id}`);
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('application/pdf');
    expect(Buffer.from(got.body).equals(pdf('paper'))).toBe(true);

    // A student outside the course, or another teacher, gets nothing.
    expect((await as(outsiderToken).get(`/files/${file.id}`)).status).toBe(404);
    expect((await as(otherTeacherToken).get(`/files/${file.id}`)).status).toBe(404);

    // The same file can't be attached to a second assignment.
    const again = await as(teacherToken)
      .post('/teacher/assignments')
      .send({ ...base(), title: 'Copy', questions: { kind: 'PDF', fileId: file.id } });
    expect(again.status).toBe(422);

    const list = (await as(teacherToken).get('/teacher/assignments')).body;
    expect(list.courses[0].modules).toEqual([{ id: sectionId, title: 'Arrays' }]);
    expect(list.assignments.find((x: { id: string }) => x.id === res.body.id)).toMatchObject({
      questionFile: file,
      submitted: 0,
      enrolled: 1,
    });
  });
});

describe('submitting a PDF', () => {
  let assignmentId: string;
  beforeAll(async () => {
    const res = await as(teacherToken)
      .post('/teacher/assignments')
      .send({
        courseId,
        sectionId,
        title: 'Queues',
        dueAt: day(2).toISOString(),
        maxMarks: 10,
        questions: { kind: 'TEXT', text: 'Implement a queue.' },
      });
    assignmentId = res.body.id;
  });

  it('needs a typed answer or a PDF', async () => {
    const res = await as(studentToken).post(`/student/assignments/${assignmentId}/submit`).send({});
    expect(res.status).toBe(422);
  });

  it("won't attach someone else's file", async () => {
    const theirs = (await upload(outsiderToken, 'submission', pdf('theirs'))).body;
    const res = await as(studentToken)
      .post(`/student/assignments/${assignmentId}/submit`)
      .send({ fileId: theirs.id });
    expect(res.status).toBe(422);
  });

  it('submits the PDF as version 1, visible to the student and the teacher only', async () => {
    const file = (await upload(studentToken, 'submission', pdf('my answers'), 'queue.pdf')).body;
    const res = await as(studentToken)
      .post(`/student/assignments/${assignmentId}/submit`)
      .send({ fileId: file.id });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ versionNo: 1, late: false });

    const a = (await as(studentToken).get(`/student/assignments/${assignmentId}`)).body;
    expect(a.versions).toEqual([
      { versionNo: 1, textBody: '', file, submittedAt: expect.any(String), late: false },
    ]);
    expect((await as(teacherToken).get(`/files/${file.id}`)).status).toBe(200);
    expect((await as(outsiderToken).get(`/files/${file.id}`)).status).toBe(404);

    const list = (await as(teacherToken).get('/teacher/assignments')).body;
    expect(list.assignments.find((x: { id: string }) => x.id === assignmentId).submitted).toBe(1);
  });
});

describe('removing a submission to re-upload it', () => {
  const make = async (title: string, extra: Record<string, unknown> = {}) =>
    (
      await as(teacherToken)
        .post('/teacher/assignments')
        .send({
          courseId,
          sectionId,
          title,
          dueAt: day(2).toISOString(),
          maxMarks: 10,
          questions: { kind: 'TEXT', text: 'Sort an array.' },
          ...extra,
        })
    ).body.id as string;
  const submitPdf = async (id: string, text = 'answers') => {
    const file = (await upload(studentToken, 'submission', pdf(text), 'answer.pdf')).body;
    const res = await as(studentToken)
      .post(`/student/assignments/${id}/submit`)
      .send({ fileId: file.id });
    expect(res.status).toBe(200);
    return file as { id: string };
  };
  const detail = async (id: string) =>
    (await as(studentToken).get(`/student/assignments/${id}`)).body;

  it('deletes the version and its PDF and gives the attempt back', async () => {
    const id = await make('Sorting');
    const file = await submitPdf(id, 'wrong file');
    let a = await detail(id);
    expect(a).toMatchObject({ canWithdraw: true, canSubmit: false });

    const res = await as(studentToken).delete(`/student/assignments/${id}/submission`);
    expect(res.status).toBe(200);
    a = await detail(id);
    expect(a).toMatchObject({ versions: [], canSubmit: true, canWithdraw: false, state: 'TODO' });
    expect(await prisma.storedFile.findUnique({ where: { id: file.id } })).toBeNull();
    expect((await as(studentToken).get(`/files/${file.id}`)).status).toBe(404);
    expect(
      await prisma.auditEvent.count({ where: { action: 'submission.withdrawn' } }),
    ).toBeGreaterThan(0);

    // The single attempt is free again.
    await submitPdf(id, 'right file');
    expect((await detail(id)).versions).toHaveLength(1);
    expect((await detail(id)).versions[0].versionNo).toBe(1);
  });

  it('refuses when nothing was submitted, and for other students', async () => {
    const id = await make('Searching');
    expect((await as(studentToken).delete(`/student/assignments/${id}/submission`)).status).toBe(
      409,
    );
    await submitPdf(id);
    expect((await as(outsiderToken).delete(`/student/assignments/${id}/submission`)).status).toBe(
      404,
    );
    expect((await detail(id)).versions).toHaveLength(1);
  });

  it('refuses once the teacher has reviewed it', async () => {
    const id = await make('Hashing');
    await submitPdf(id);
    const sub = await prisma.submission.findFirstOrThrow({
      where: { assignmentId: id },
      include: { versions: true },
    });
    const reviewer = await prisma.courseStaff.findFirstOrThrow({ where: { courseId } });
    await prisma.submissionReview.create({
      data: {
        submissionId: sub.id,
        versionId: sub.versions[0]!.id,
        reviewerId: reviewer.userId,
        action: 'GRADE',
        score: 8,
      },
    });
    await prisma.submission.update({ where: { id: sub.id }, data: { status: 'GRADED' } });
    expect((await detail(id)).canWithdraw).toBe(false);
    expect((await as(studentToken).delete(`/student/assignments/${id}/submission`)).status).toBe(
      409,
    );
    expect((await detail(id)).versions).toHaveLength(1);
  });

  it('refuses after the late cutoff', async () => {
    const id = await make('Trees');
    await submitPdf(id);
    await prisma.assignment.update({
      where: { activityId: id },
      data: { dueAt: day(-2), cutoffAt: day(-1) },
    });
    expect((await detail(id)).canWithdraw).toBe(false);
    expect(
      (await as(studentToken).delete(`/student/assignments/${id}/submission`)).status,
    ).not.toBe(200);
    expect((await detail(id)).versions).toHaveLength(1);
  });
});
