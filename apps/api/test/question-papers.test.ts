import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

let token: string;
let courseId: string;
let otherCourseId: string;
const ids: Record<string, string> = {};

const DAY = 864e5;
const day = (d: number) => new Date(Math.floor((Date.now() + d * DAY) / DAY) * DAY);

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
  await prisma.studentProfile.create({
    data: {
      userId: student.id,
      registrationNo: randomUUID().slice(0, 8),
      institutionId: fx.institution.id,
    },
  });
  const course = (code: string, enrol: boolean) =>
    prisma.course.create({
      data: {
        institutionId: fx.institution.id,
        departmentId: fx.department.id,
        semesterId: sem.id,
        code,
        title: `Course ${code}`,
        status: 'PUBLISHED',
        ...(enrol ? { enrolments: { create: { userId: student.id } } } : {}),
      },
    });
  courseId = (await course('PY1', true)).id;
  otherCourseId = (await course('NET1', false)).id;

  const paper = (
    key: string,
    course: string,
    o: { daysAgo: number; status?: 'PUBLISHED' | 'DRAFT'; fileUrl?: string },
  ) =>
    prisma.questionPaper
      .create({
        data: {
          courseId: course,
          title: key,
          kind: 'INTERNAL',
          heldOn: day(-o.daysAgo),
          durationMinutes: 90,
          maxMarks: 50,
          body: `## ${key}\n\n1. A question`,
          fileUrl: o.fileUrl ?? null,
          status: o.status ?? 'PUBLISHED',
        },
      })
      .then((p) => (ids[key] = p.id));
  await paper('older', courseId, { daysAgo: 300, fileUrl: 'https://example.edu/a.pdf' });
  await paper('newer', courseId, { daysAgo: 30 });
  await paper('draft', courseId, { daysAgo: 1, status: 'DRAFT' });
  await paper('elsewhere', otherCourseId, { daysAgo: 10 });

  const res = await http()
    .post('/v1/auth/login')
    .send({ identifier: student.username, password: TEST_PASSWORD });
  token = res.body.accessToken;
});
afterAll(async () => {
  await app?.close();
});

const get = (path: string) =>
  http().get(`/v1/student${path}`).set('authorization', `Bearer ${token}`);

describe('GET /v1/student/courses/:id/papers', () => {
  it('lists published papers, newest first, without bodies', async () => {
    const res = await get(`/courses/${courseId}/papers`);
    expect(res.status).toBe(200);
    expect(res.body.map((p: { title: string }) => p.title)).toEqual(['newer', 'older']);
    expect(res.body[1]).toMatchObject({
      kind: 'INTERNAL',
      maxMarks: 50,
      durationMinutes: 90,
      hasFile: true,
    });
    expect(res.body[0].heldOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.body[0]).not.toHaveProperty('body');
  });

  it("returns 404 for a course the student isn't enrolled in", async () => {
    expect((await get(`/courses/${otherCourseId}/papers`)).status).toBe(404);
  });

  it('counts published papers on the course itself', async () => {
    const res = await get(`/courses/${courseId}`);
    expect(res.status).toBe(200);
    expect(res.body.paperCount).toBe(2);
  });
});

describe('GET /v1/student/papers/:id', () => {
  it('returns the paper with its course and the other papers', async () => {
    const res = await get(`/papers/${ids.older}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: 'older',
      body: '## older\n\n1. A question',
      fileUrl: 'https://example.edu/a.pdf',
      course: { id: courseId, code: 'PY1' },
    });
    expect(res.body.others.map((p: { title: string }) => p.title)).toEqual(['newer']);
  });

  it('hides drafts and papers from other courses behind the same 404', async () => {
    for (const key of ['draft', 'elsewhere']) {
      const res = await get(`/papers/${ids[key]}`);
      expect(res.status).toBe(404);
    }
    // A well-formed id (UUIDv7, like every id here) that doesn't exist.
    expect((await get(`/papers/${ids.older!.slice(0, 24)}000000000000`)).status).toBe(404);
  });

  it('requires a student', async () => {
    const res = await http().get(`/v1/student/papers/${ids.older}`);
    expect(res.status).toBe(401);
  });
});
