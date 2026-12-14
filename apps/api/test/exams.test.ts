import { autoMark, type ExamDraft } from '@ailab/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ExamTakingService } from '../src/exams/exam-taking.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * Exam mode: teachers build and publish; students take it once in one live tab; the server owns
 * the clock, the key and the violation count; teachers mark, extend and release into marks.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
const tokens: Record<'teacher' | 'other' | 'amal' | 'bina' | 'outsider', string> = {} as never;
const ids: Record<string, string> = {};
let courseId: string;

const MIN = 60_000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

const draft = (over: Partial<ExamDraft> = {}): ExamDraft => ({
  title: 'Unit test 1',
  instructions: 'Answer every question.',
  opensAt: iso(-MIN),
  closesAt: iso(60 * MIN),
  durationMinutes: 30,
  marksComponent: 'test1',
  questions: [
    { type: 'SINGLE', prompt: 'Pick B', options: ['A', 'B', 'C'], answer: { choice: 1 }, marks: 2 },
    {
      type: 'MULTIPLE',
      prompt: 'Pick A and C',
      options: ['A', 'B', 'C'],
      answer: { choices: [0, 2] },
      marks: 2,
    },
    {
      type: 'TRUE_FALSE',
      prompt: 'Python is typed dynamically',
      answer: { value: true },
      marks: 1,
    },
    { type: 'NUMERIC', prompt: '7 / 2', answer: { value: 3.5, tolerance: 0 }, marks: 1 },
    { type: 'SHORT', prompt: 'Keyword for a loop', answer: { accepted: ['for'] }, marks: 2 },
    { type: 'CODE', prompt: 'Reverse a list', language: 'Python', marks: 2 },
  ],
  ...over,
});

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  const fx = await makeInstitution(prisma);
  const year = await prisma.academicYear.create({
    data: {
      institutionId: fx.institution.id,
      label: `2026-${randomUUID().slice(0, 4)}`,
      startsOn: new Date(Date.now() - 200 * 864e5),
      endsOn: new Date(Date.now() + 160 * 864e5),
    },
  });
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      number: 6,
      label: 'Semester 6',
      startsOn: new Date(Date.now() - 60 * 864e5),
      endsOn: new Date(Date.now() + 60 * 864e5),
    },
  });
  const teacher = await fx.makeUser({ role: 'TEACHER' });
  const other = await fx.makeUser({ role: 'TEACHER' });
  const amal = await fx.makeUser({ role: 'STUDENT' });
  const bina = await fx.makeUser({ role: 'STUDENT' });
  const outsider = await fx.makeUser({ role: 'STUDENT' });
  ids.amal = amal.id;
  ids.bina = bina.id;
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'PY1',
      title: 'Python',
      status: 'PUBLISHED',
      staff: { create: { userId: teacher.id } },
      enrolments: { create: [{ userId: amal.id }, { userId: bina.id }] },
    },
  });
  courseId = course.id;
  for (const [k, u] of Object.entries({ teacher, other, amal, bina, outsider })) {
    const res = await http()
      .post('/v1/auth/login')
      .send({ identifier: u.username, password: TEST_PASSWORD });
    tokens[k as keyof typeof tokens] = res.body.accessToken;
  }
});
afterAll(async () => {
  await app?.close();
});

const as = (who: keyof typeof tokens) => ({
  get: (path: string) => http().get(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`),
  post: (path: string, body: object = {}) =>
    http().post(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`).send(body),
  put: (path: string, body: object) =>
    http().put(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`).send(body),
  del: (path: string) => http().delete(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`),
});

describe('autoMark', () => {
  it('marks objective questions all-or-nothing and leaves judgement to the teacher', () => {
    expect(autoMark('SINGLE', { choice: 1 }, { choice: 1 }, 2)).toBe(2);
    expect(autoMark('SINGLE', { choice: 1 }, { choice: 0 }, 2)).toBe(0);
    expect(autoMark('MULTIPLE', { choices: [0, 2] }, { choices: [2, 0] }, 2)).toBe(2);
    expect(autoMark('MULTIPLE', { choices: [0, 2] }, { choices: [0] }, 2)).toBe(0);
    expect(autoMark('TRUE_FALSE', { value: true }, { value: false }, 1)).toBe(0);
    expect(autoMark('NUMERIC', { value: 3.5, tolerance: 0.1 }, { value: 3.58 }, 1)).toBe(1);
    expect(autoMark('SHORT', { accepted: ['for'] }, { text: '  FOR ' }, 2)).toBe(2);
    expect(autoMark('SHORT', { accepted: ['for'] }, { text: 'while' }, 2)).toBeNull();
    expect(autoMark('CODE', null, { text: 'x[::-1]' }, 2)).toBeNull();
    expect(autoMark('SINGLE', { choice: 1 }, null, 2)).toBe(0);
  });
});

describe('authoring', () => {
  it('validates the paper', async () => {
    const res = await as('teacher').post(`/teacher/courses/${courseId}/exams`, {
      ...draft(),
      questions: [{ type: 'SINGLE', prompt: 'x', options: ['only'], marks: 1 }],
    });
    expect(res.status).toBe(422);
  });

  it('creates a draft that only its course teachers can see', async () => {
    const res = await as('teacher').post(`/teacher/courses/${courseId}/exams`, draft());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: 'DRAFT',
      totalMarks: 10,
      questionCount: 6,
      locked: false,
    });
    ids.exam = res.body.id;
    expect((await as('other').get(`/teacher/exams/${ids.exam}`)).status).toBe(404);
    expect((await as('amal').get(`/student/exams/${ids.exam}`)).status).toBe(404);
  });

  it('publishes and tells the class', async () => {
    const res = await as('teacher').post(`/teacher/exams/${ids.exam}/publish`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('PUBLISHED');
    const n = await prisma.notification.count({ where: { userId: ids.amal, type: 'exam' } });
    expect(n).toBe(1);
    const list = await as('amal').get(`/student/courses/${courseId}/exams`);
    expect(list.body[0]).toMatchObject({ id: ids.exam, state: 'open', totalMarks: 10 });
    expect((await as('outsider').get(`/student/exams/${ids.exam}`)).status).toBe(404);
  });
});

describe('taking', () => {
  let key: string;
  let attempt: string;
  let qs: { id: string; type: string; options: { index: number; text: string }[] }[];

  it('starts with a deadline from the server and no answer key', async () => {
    const res = await as('amal').post(`/student/exams/${ids.exam}/start`);
    expect(res.status).toBe(200);
    key = res.body.sessionKey;
    attempt = res.body.attemptId;
    qs = res.body.questions;
    expect(qs).toHaveLength(6);
    expect(JSON.stringify(res.body)).not.toContain('"answer"');
    expect(JSON.stringify(res.body)).not.toContain('accepted');
    const left = Date.parse(res.body.deadlineAt) - Date.now();
    expect(left).toBeGreaterThan(29 * MIN);
    expect(left).toBeLessThanOrEqual(30 * MIN);
  });

  it('saves answers by original option index and marks objective ones', async () => {
    const q = (t: string) => qs.find((x) => x.type === t)!;
    const save = (qid: string, response: object | null, k = key) =>
      as('amal').put(`/student/exam-attempts/${attempt}/answers/${qid}`, {
        sessionKey: k,
        response,
      });
    expect((await save(q('SINGLE').id, { choice: 1 })).status).toBe(200);
    expect((await save(q('MULTIPLE').id, { choices: [0, 2] })).status).toBe(200);
    expect((await save(q('TRUE_FALSE').id, { value: false })).status).toBe(200);
    expect((await save(q('SHORT').id, { text: 'loop' })).status).toBe(200);
    expect((await save(q('CODE').id, { text: 'xs[::-1]' })).status).toBe(200);
    expect((await save(q('SINGLE').id, { text: 'nope' })).status).toBe(422);
    const rows = await prisma.examAnswer.findMany({ where: { attemptId: attempt } });
    const marks = Object.fromEntries(
      rows.map((r) => [r.questionId, r.autoMarks && Number(r.autoMarks)]),
    );
    expect(marks[q('SINGLE').id]).toBe(2);
    expect(marks[q('TRUE_FALSE').id]).toBe(0);
    expect(marks[q('SHORT').id]).toBeNull();
  });

  it('hands the attempt to the newest tab and locks the old one', async () => {
    const res = await as('amal').post(`/student/exams/${ids.exam}/start`);
    expect(res.body.attemptId).toBe(attempt);
    expect(res.body.answers[qs.find((x) => x.type === 'CODE')!.id]).toEqual({ text: 'xs[::-1]' });
    const old = key;
    key = res.body.sessionKey;
    const stale = await as('amal').post(`/student/exam-attempts/${attempt}/events`, {
      sessionKey: old,
    });
    expect(stale.status).toBe(409);
    // The old tab was live moments ago, so the takeover counts.
    expect(res.body.violationCount).toBe(1);
  });

  it('treats a reload of the same tab as coming back, not a second tab', async () => {
    const res = await as('amal').post(`/student/exams/${ids.exam}/start`, { resumeKey: key });
    expect(res.body.violationCount).toBe(1);
    key = res.body.sessionKey;
  });

  it('counts what matters, once per incident, and logs the rest', async () => {
    const t = Date.now();
    const at = (ms: number) => new Date(t + ms).toISOString();
    const res = await as('amal').post(`/student/exam-attempts/${attempt}/events`, {
      sessionKey: key,
      events: [
        { type: 'copy', clientAt: at(0) },
        { type: 'focus_lost', clientAt: at(100), detail: { seconds: 0.5 } },
        { type: 'tab_hidden', clientAt: at(200), detail: { seconds: 4 } },
        { type: 'focus_lost', clientAt: at(400), detail: { seconds: 4 } },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ counted: 1, violationCount: 2, status: 'IN_PROGRESS' });
    const events = await prisma.examEvent.findMany({ where: { attemptId: attempt } });
    expect(events.filter((e) => e.counted)).toHaveLength(2); // takeover + tab switch
  });

  it('submits automatically at the limit', async () => {
    const res = await as('amal').post(`/student/exam-attempts/${attempt}/events`, {
      sessionKey: key,
      events: [{ type: 'paste', clientAt: new Date().toISOString(), detail: { length: 120 } }],
    });
    expect(res.body).toMatchObject({
      status: 'SUBMITTED',
      submitReason: 'VIOLATIONS',
      violationCount: 3,
    });
    const save = await as('amal').put(`/student/exam-attempts/${attempt}/answers/${qs[0]!.id}`, {
      sessionKey: key,
      response: { choice: 0 },
    });
    expect(save.status).toBe(422);
    expect((await as('amal').post(`/student/exams/${ids.exam}/start`)).status).toBe(409);
    ids.amalAttempt = attempt;
  });
});

describe('the server clock', () => {
  it('closes an attempt past its deadline even with no browser', async () => {
    const res = await as('bina').post(`/student/exams/${ids.exam}/start`);
    ids.binaAttempt = res.body.attemptId;
    const q = res.body.questions.find((x: { type: string }) => x.type === 'SINGLE');
    await as('bina').put(`/student/exam-attempts/${ids.binaAttempt}/answers/${q.id}`, {
      sessionKey: res.body.sessionKey,
      response: { choice: 1 },
    });
    await prisma.examAttempt.update({
      where: { id: ids.binaAttempt },
      data: { deadlineAt: new Date(Date.now() - MIN) },
    });
    const closed = await app.get(ExamTakingService).closeExpired({ examId: ids.exam });
    expect(closed).toBe(1);
    const a = await prisma.examAttempt.findUniqueOrThrow({ where: { id: ids.binaAttempt } });
    expect(a).toMatchObject({ status: 'SUBMITTED', submitReason: 'TIME' });
    expect(Number(a.score)).toBe(2);
  });

  it('lets the teacher reopen with a recorded reason', async () => {
    const res = await as('teacher').post(`/teacher/exam-attempts/${ids.binaAttempt}/extend`, {
      minutes: 10,
      reason: 'Power cut in the lab',
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('IN_PROGRESS');
    expect(res.body.events.at(-1)).toMatchObject({ type: 'reopened', detail: { minutes: 10 } });
    const audit = await prisma.auditEvent.findFirst({
      where: { entityId: ids.binaAttempt, action: 'exam.attempt_reopened' },
    });
    expect(audit?.reason).toBe('Power cut in the lab');
    const again = await as('bina').post(`/student/exams/${ids.exam}/start`);
    await as('bina').post(`/student/exam-attempts/${ids.binaAttempt}/submit`, {
      sessionKey: again.body.sessionKey,
    });
  });

  it('refuses to edit or delete once students have started', async () => {
    expect((await as('teacher').put(`/teacher/exams/${ids.exam}`, draft())).status).toBe(409);
    expect((await as('teacher').del(`/teacher/exams/${ids.exam}`)).status).toBe(409);
  });
});

describe('results', () => {
  it('shows the class with violations and who needs marking', async () => {
    const res = await as('teacher').get(`/teacher/exams/${ids.exam}/attempts`);
    expect(res.status).toBe(200);
    const amal = res.body.rows.find((r: { student: { id: string } }) => r.student.id === ids.amal);
    expect(amal).toMatchObject({
      state: 'submitted',
      violationCount: 3,
      submitReason: 'VIOLATIONS',
      needsReview: true,
    });
  });

  it('will not release while the exam is open or answers are unmarked', async () => {
    const res = await as('teacher').post(`/teacher/exams/${ids.exam}/release`);
    expect(res.status).toBe(422);
  });

  it('grades short and code answers, then releases into marks', async () => {
    const review = await as('teacher').get(`/teacher/exam-attempts/${ids.amalAttempt}`);
    expect(review.body.events.some((e: { type: string }) => e.type === 'paste')).toBe(true);
    const pending = review.body.questions.filter(
      (q: { type: string }) => q.type === 'SHORT' || q.type === 'CODE',
    );
    const graded = await as('teacher').put(`/teacher/exam-attempts/${ids.amalAttempt}/grades`, {
      grades: pending.map((q: { id: string }) => ({
        questionId: q.id,
        marks: 1,
        feedback: 'Close.',
      })),
    });
    expect(graded.status).toBe(200);
    // 2 (single) + 2 (multiple) + 0 (true/false) + 1 + 1 = 6
    expect(graded.body.score).toBe(6);
    const tooMany = await as('teacher').put(`/teacher/exam-attempts/${ids.amalAttempt}/grades`, {
      grades: [{ questionId: pending[0].id, marks: 5 }],
    });
    expect(tooMany.status).toBe(422);

    await prisma.exam.update({
      where: { id: ids.exam },
      data: { closesAt: new Date(Date.now() - MIN) },
    });
    const res = await as('teacher').post(`/teacher/exams/${ids.exam}/release`);
    expect(res.status).toBe(200);
    expect(res.body.exam.status).toBe('RESULTS_RELEASED');
    // 6 / 10 of Test 1 (out of 20) = 12
    const mark = await prisma.assessmentMark.findFirst({
      where: { courseId, studentId: ids.amal, component: 'test1' },
    });
    expect(Number(mark?.marks)).toBe(12);

    const result = await as('amal').get(`/student/exams/${ids.exam}/result`);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ score: 6, totalMarks: 10, submitReason: 'VIOLATIONS' });
    expect(result.body.questions.find((q: { type: string }) => q.type === 'CODE').feedback).toBe(
      'Close.',
    );
  });
});
