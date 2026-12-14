import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * The teacher workspace: the overview and roster numbers, taking and correcting attendance
 * (with the below-threshold warning), and authoring content. Assistants can look and take
 * attendance; creating things is for the course teacher.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

type Who = 'teacher' | 'assistant' | 'outsider' | 'student';
const tokens: Record<Who, string> = { teacher: '', assistant: '', outsider: '', student: '' };
let studentId: string;
let otherId: string;
let courseId: string;
let sectionId: string;

const DAY = 864e5;
const at = (ms: number) => new Date(Date.now() + ms);

async function login(username: string) {
  const res = await http()
    .post('/v1/auth/login')
    .send({ identifier: username, password: TEST_PASSWORD });
  return res.body.accessToken as string;
}

const as = (who: Who) => {
  const auth = (r: ReturnType<ReturnType<typeof http>['get']>) =>
    r.set('authorization', `Bearer ${tokens[who]}`);
  return {
    get: (path: string) => auth(http().get(`/v1${path}`)),
    post: (path: string) => auth(http().post(`/v1${path}`)),
    put: (path: string) => auth(http().put(`/v1${path}`)),
    patch: (path: string) => auth(http().patch(`/v1${path}`)),
  };
};

const notes = (userId: string, type: string) =>
  prisma.notification.count({ where: { userId, type } });

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  const fx = await makeInstitution(prisma);
  const year = await prisma.academicYear.create({
    data: {
      institutionId: fx.institution.id,
      label: `2026-${randomUUID().slice(0, 4)}`,
      startsOn: at(-200 * DAY),
      endsOn: at(160 * DAY),
    },
  });
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      number: 3,
      label: 'Semester 3',
      startsOn: at(-60 * DAY),
      endsOn: at(60 * DAY),
    },
  });
  const [student, other, teacher, assistant, outsider] = await Promise.all([
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'TEACHER' }),
  ]);
  studentId = student.id;
  otherId = other.id;
  await prisma.studentProfile.createMany({
    data: [
      { userId: student.id, registrationNo: 'W-01', institutionId: fx.institution.id },
      { userId: other.id, registrationNo: 'W-02', institutionId: fx.institution.id },
    ],
  });
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'DS2',
      title: 'Data Structures',
      status: 'PUBLISHED',
      enrolments: { create: [{ userId: student.id }, { userId: other.id }] },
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
      data: { courseId, title: 'Lists', position: 1, status: 'PUBLISHED' },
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

const session = (startOffset: number) =>
  as('teacher')
    .post(`/teacher/classes/${courseId}/sessions`)
    .send({
      kind: 'LECTURE',
      startsAt: at(startOffset).toISOString(),
      endsAt: at(startOffset + 3600e3).toISOString(),
    });

describe('who can do what', () => {
  it('keeps the workspace to staff, and creating to the course teacher', async () => {
    expect((await as('student').get('/teacher/overview')).status).toBe(403);
    expect((await as('outsider').get(`/teacher/classes/${courseId}`)).status).toBe(404);
    expect((await as('assistant').get(`/teacher/classes/${courseId}`)).body.role).toBe('ASSISTANT');

    const denied = [
      as('assistant').post(`/teacher/classes/${courseId}/modules`).send({ title: 'Trees' }),
      as('assistant')
        .post(`/teacher/classes/${courseId}/announcements`)
        .send({ title: 'Hi', body: 'Hello' }),
      as('assistant')
        .post(`/teacher/classes/${courseId}/sessions`)
        .send({
          kind: 'LAB',
          startsAt: at(DAY).toISOString(),
          endsAt: at(DAY + 3600e3).toISOString(),
        }),
    ];
    for (const r of await Promise.all(denied)) expect(r.status).toBe(403);
    expect(
      (await as('outsider').post(`/teacher/classes/${courseId}/modules`).send({ title: 'X' }))
        .status,
    ).toBe(404);
  });

  it('limits the schedule to about two months at a time', async () => {
    const from = at(0).toISOString();
    const ok = await as('teacher').get(
      `/teacher/schedule?from=${from}&to=${at(7 * DAY).toISOString()}`,
    );
    expect(ok.status).toBe(200);
    const tooLong = await as('teacher').get(
      `/teacher/schedule?from=${from}&to=${at(90 * DAY).toISOString()}`,
    );
    expect(tooLong.status).toBe(422);
  });
});

describe('attendance', () => {
  it("won't take attendance for a session that hasn't started", async () => {
    const res = await session(2 * DAY);
    expect(res.status).toBe(201);
    const save = await as('teacher')
      .put(`/teacher/sessions/${res.body.id}/attendance`)
      .send({ marks: [{ studentId, status: 'PRESENT' }] });
    expect(save.status).toBe(409);
  });

  it('takes attendance, warns who drops below the threshold, and records corrections', async () => {
    const id = (await session(-2 * 3600e3)).body.id as string;
    const before = await notes(studentId, 'attendance');

    // Only the absentee is sent; everyone else starts as present.
    const taken = await as('assistant')
      .put(`/teacher/sessions/${id}/attendance`)
      .send({ marks: [{ studentId, status: 'ABSENT' }] });
    expect(taken.status).toBe(200);
    expect(taken.body).toMatchObject({ changed: 2, warned: 1 });
    expect(await notes(studentId, 'attendance')).toBe(before + 1);
    expect(await notes(otherId, 'attendance')).toBe(0);

    const detail = (await as('teacher').get(`/teacher/sessions/${id}`)).body;
    expect(detail.session.takenAt).not.toBeNull();
    const row = (sid: string) =>
      detail.roster.find((r: { student: { id: string } }) => r.student.id === sid);
    expect(row(studentId)).toMatchObject({ status: 'ABSENT', pct: 0 });
    expect(row(otherId)).toMatchObject({ status: 'PRESENT', pct: 100 });

    const roster = (await as('teacher').get(`/teacher/classes/${courseId}/students`)).body;
    const mine = roster.rows.find((r: { student: { id: string } }) => r.student.id === studentId);
    expect(mine.risk).toContain('ATTENDANCE');

    const overview = (await as('teacher').get('/teacher/overview')).body;
    expect(overview.classes.find((c: { id: string }) => c.id === courseId)).toMatchObject({
      students: 2,
      attendancePct: 50,
      atRisk: 1,
    });

    // Correct it: late counts as attended, so nobody is warned again.
    const fixed = await as('teacher')
      .put(`/teacher/sessions/${id}/attendance`)
      .send({ marks: [{ studentId, status: 'LATE' }] });
    expect(fixed.body).toMatchObject({ changed: 1, warned: 0 });
    const log = await prisma.auditEvent.findFirst({
      where: { entityId: id, action: 'attendance.corrected' },
    });
    expect(log?.after).toMatchObject({ marks: [{ studentId, status: 'LATE' }] });
    expect((await as('student').get('/student/attendance')).status).toBe(200);
  });

  it('rejects marks for students outside the class', async () => {
    const id = (await session(-3600e3)).body.id as string;
    const res = await as('teacher')
      .put(`/teacher/sessions/${id}/attendance`)
      .send({ marks: [{ studentId: randomUUID(), status: 'PRESENT' }] });
    expect(res.status).toBe(422);
  });
});

describe('authoring', () => {
  it('adds modules and readings; publishing tells the class once', async () => {
    const mod = await as('teacher')
      .post(`/teacher/classes/${courseId}/modules`)
      .send({ title: 'Trees', summary: 'Binary trees', publish: true });
    expect(mod.status).toBe(201);

    const before = await notes(studentId, 'resource');
    const draft = await as('teacher').post(`/teacher/classes/${courseId}/resources`).send({
      sectionId: mod.body.id,
      title: 'Traversals',
      kind: 'PAGE',
      body: '# In order',
      publish: false,
    });
    expect(draft.status).toBe(201);
    expect(await notes(studentId, 'resource')).toBe(before);

    const bad = await as('teacher')
      .post(`/teacher/classes/${courseId}/resources`)
      .send({ sectionId: mod.body.id, title: 'Link', kind: 'URL', url: 'javascript:alert(1)' });
    expect(bad.status).toBe(422);

    await as('teacher')
      .patch(`/teacher/activities/${draft.body.id}`)
      .send({ status: 'PUBLISHED' })
      .expect(200);
    await as('teacher')
      .patch(`/teacher/activities/${draft.body.id}`)
      .send({ status: 'HIDDEN' })
      .expect(200);
    await as('teacher')
      .patch(`/teacher/activities/${draft.body.id}`)
      .send({ status: 'PUBLISHED' })
      .expect(200);
    expect(await notes(studentId, 'resource')).toBe(before + 1);

    const content = (await as('assistant').get(`/teacher/classes/${courseId}/content`)).body;
    expect(content.canEdit).toBe(false);
    const trees = content.modules.find((m: { id: string }) => m.id === mod.body.id);
    expect(trees.activities).toMatchObject([{ title: 'Traversals', status: 'PUBLISHED' }]);
  });

  it('numbers experiments in order and stores their tests', async () => {
    const make = (title: string) =>
      as('teacher')
        .post(`/teacher/classes/${courseId}/experiments`)
        .send({
          sectionId,
          title,
          aim: 'Implement it',
          language: 'python',
          dueAt: at(5 * DAY).toISOString(),
          maxMarks: 10,
          testCases: [
            { input: '1 2', expectedOutput: '3' },
            { input: '5 5', expectedOutput: '10', hidden: true },
          ],
        });
    const a = await make('Linked list');
    const b = await make('Stack');
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(b.body.number).toBe(a.body.number + 1);
    const lab = (await as('teacher').get(`/teacher/classes/${courseId}/lab`)).body;
    expect(lab.find((e: { id: string }) => e.id === b.body.id)).toMatchObject({
      number: b.body.number,
      tests: 2,
      hiddenTests: 1,
      enrolled: 2,
    });
  });

  it('posts announcements and question papers', async () => {
    const before = await notes(otherId, 'announcement');
    await as('teacher')
      .post(`/teacher/classes/${courseId}/announcements`)
      .send({ title: 'Quiz on Friday', body: 'Bring a pen.' })
      .expect(201);
    expect(await notes(otherId, 'announcement')).toBe(before + 1);

    const paper = await as('teacher').post(`/teacher/classes/${courseId}/papers`).send({
      title: 'Internal 1',
      kind: 'INTERNAL',
      heldOn: '2026-09-10',
      durationMinutes: 90,
      maxMarks: 50,
      body: '1. Define a tree.',
      publish: false,
    });
    expect(paper.status).toBe(201);
    await as('teacher')
      .patch(`/teacher/papers/${paper.body.id}`)
      .send({ status: 'PUBLISHED' })
      .expect(200);
    const papers = (await as('assistant').get(`/teacher/classes/${courseId}/papers`)).body;
    expect(papers.canEdit).toBe(false);
    expect(papers.items).toMatchObject([{ title: 'Internal 1', status: 'PUBLISHED' }]);
  });
});
