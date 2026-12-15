import type { QuizRequest } from '@ailab/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * Course quizzes: course teachers build and publish; enrolled students answer once; choice
 * answers are marked by the server, short answers by a teacher; results appear on release.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
const tokens: Record<'teacher' | 'other' | 'amal' | 'bina' | 'outsider', string> = {} as never;
let courseId: string;

const quiz = (over: Partial<QuizRequest> = {}): QuizRequest => ({
  title: 'Loops quiz',
  instructions: 'Answer both.',
  closesAt: null,
  questions: [
    {
      type: 'CHOICE',
      prompt: 'Which loop runs at least once?',
      options: ['for', 'do-while', 'while'],
      correctOption: 1,
      marks: 2,
    },
    { type: 'SHORT', prompt: 'Explain a for loop.', marks: 3 },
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
      number: 3,
      label: 'Semester 3',
      startsOn: new Date(Date.now() - 60 * 864e5),
      endsOn: new Date(Date.now() + 60 * 864e5),
    },
  });
  const teacher = await fx.makeUser({ role: 'TEACHER' });
  const other = await fx.makeUser({ role: 'TEACHER' });
  const amal = await fx.makeUser({ role: 'STUDENT' });
  const bina = await fx.makeUser({ role: 'STUDENT' });
  const outsider = await fx.makeUser({ role: 'STUDENT' });
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'QZ1',
      title: 'Quizzing',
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

async function published() {
  const c = await as('teacher').post(`/teacher/courses/${courseId}/quizzes`, quiz());
  expect(c.status).toBe(201);
  expect((await as('teacher').post(`/teacher/quizzes/${c.body.id}/publish`)).status).toBe(204);
  const d = await as('teacher').get(`/teacher/quizzes/${c.body.id}`);
  return {
    id: c.body.id as string,
    questions: d.body.questionList as { id: string; type: string }[],
  };
}

describe('authoring', () => {
  it('validates questions with field errors (422)', async () => {
    const res = await as('teacher').post(
      `/teacher/courses/${courseId}/quizzes`,
      quiz({
        questions: [
          { type: 'CHOICE', prompt: 'x', options: ['a', 'b'], correctOption: 5, marks: 1 },
        ],
      }),
    );
    expect(res.status).toBe(422);
    expect(res.body.errors[0].path).toBe('questions.0.correctOption');
    const marks = await as('teacher').post(
      `/teacher/courses/${courseId}/quizzes`,
      quiz({ questions: [{ type: 'SHORT', prompt: 'x', marks: 0 }] }),
    );
    expect(marks.status).toBe(422);
  });

  it('only the course teacher can create; others get 404 and students 403', async () => {
    expect((await as('other').post(`/teacher/courses/${courseId}/quizzes`, quiz())).status).toBe(
      404,
    );
    expect((await as('amal').post(`/teacher/courses/${courseId}/quizzes`, quiz())).status).toBe(
      403,
    );
  });

  it('will not publish an empty quiz', async () => {
    const c = await as('teacher').post(
      `/teacher/courses/${courseId}/quizzes`,
      quiz({ questions: [] }),
    );
    const res = await as('teacher').post(`/teacher/quizzes/${c.body.id}/publish`);
    expect(res.status).toBe(422);
    expect((await as('teacher').del(`/teacher/quizzes/${c.body.id}`)).status).toBe(204);
  });

  it('hides drafts from students and never sends them the key', async () => {
    const c = await as('teacher').post(`/teacher/courses/${courseId}/quizzes`, quiz());
    expect((await as('amal').get(`/student/quizzes/${c.body.id}`)).status).toBe(404);
    await as('teacher').post(`/teacher/quizzes/${c.body.id}/publish`);
    const s = await as('amal').get(`/student/quizzes/${c.body.id}`);
    expect(s.status).toBe(200);
    expect(
      s.body.questionList.every((q: { correctOption: unknown }) => q.correctOption === null),
    ).toBe(true);
    expect(JSON.stringify(s.body)).not.toContain('"correctOption":1');
    expect((await as('outsider').get(`/student/quizzes/${c.body.id}`)).status).toBe(404);
    // Back to draft while nobody has started: hidden again.
    expect((await as('teacher').post(`/teacher/quizzes/${c.body.id}/unpublish`)).status).toBe(204);
    expect((await as('amal').get(`/student/quizzes/${c.body.id}`)).status).toBe(404);
  });
});

describe('answering and grading', () => {
  it('auto-marks choices, waits for a teacher on short answers, and releases', async () => {
    const { id, questions } = await published();
    const choice = questions[0]!;
    const short = questions[1]!;

    // Save first (survives a refresh), then submit.
    const save = await as('amal').put(`/student/quizzes/${id}/answers`, {
      answers: [{ questionId: choice.id, choice: 1 }],
    });
    expect(save.status).toBe(200);
    const again = await as('amal').get(`/student/quizzes/${id}`);
    expect(again.body.state).toBe('IN_PROGRESS');
    expect(again.body.answers[0].choice).toBe(1);

    const answers = {
      answers: [
        { questionId: choice.id, choice: 1 },
        { questionId: short.id, text: 'Repeats n times' },
      ],
    };
    const sub = await as('amal').post(`/student/quizzes/${id}/submit`, answers);
    expect(sub.status).toBe(200);
    expect(sub.body.state).toBe('SUBMITTED');
    expect(sub.body.score).toBeNull(); // not released

    // Duplicate submission and later saves are refused.
    expect((await as('amal').post(`/student/quizzes/${id}/submit`, answers)).status).toBe(409);
    expect((await as('amal').put(`/student/quizzes/${id}/answers`, answers)).status).toBe(409);

    // Questions are now locked; unpublishing is refused.
    expect(
      (await as('teacher').put(`/teacher/quizzes/${id}`, quiz({ questions: [] }))).status,
    ).toBe(409);
    expect((await as('teacher').post(`/teacher/quizzes/${id}/unpublish`)).status).toBe(409);
    // Title can still change.
    expect(
      (await as('teacher').put(`/teacher/quizzes/${id}`, quiz({ title: 'Loops quiz (A)' }))).status,
    ).toBe(204);

    const rows = await as('teacher').get(`/teacher/quizzes/${id}/attempts`);
    const amalRow = rows.body.find(
      (r: { attemptId: string | null; grading: string }) => r.attemptId,
    );
    expect(amalRow.grading).toBe('AWAITING_REVIEW');
    expect(amalRow.score).toBe(2);

    // Release is blocked while answers wait for marks.
    expect((await as('teacher').post(`/teacher/quizzes/${id}/release`)).status).toBe(409);

    // Marks above the question's maximum are rejected.
    const tooMany = await as('teacher').put(`/teacher/quiz-attempts/${amalRow.attemptId}/grades`, {
      grades: [{ questionId: short.id, marks: 9 }],
    });
    expect(tooMany.status).toBe(422);
    // Another teacher cannot see or grade it.
    expect((await as('other').get(`/teacher/quiz-attempts/${amalRow.attemptId}`)).status).toBe(404);

    const g = await as('teacher').put(`/teacher/quiz-attempts/${amalRow.attemptId}/grades`, {
      grades: [{ questionId: short.id, marks: 2.5, feedback: 'Mention the counter.' }],
    });
    expect(g.status).toBe(200);
    expect(g.body.grading).toBe('GRADED');
    expect(g.body.score).toBe(4.5);

    // Before release the student still sees no marks or feedback.
    const before = await as('amal').get(`/student/quizzes/${id}`);
    expect(before.body.score).toBeNull();
    expect(before.body.answers.every((a: { feedback: string }) => a.feedback === '')).toBe(true);

    expect((await as('teacher').post(`/teacher/quizzes/${id}/release`)).status).toBe(204);
    const after = await as('amal').get(`/student/quizzes/${id}`);
    expect(after.body.released).toBe(true);
    expect(after.body.score).toBe(4.5);
    expect(after.body.questionList[0].correctOption).toBe(1);
    expect(
      after.body.answers.find((a: { questionId: string }) => a.questionId === short.id).feedback,
    ).toBe('Mention the counter.');

    // Bina never answered: she sees no one else's work.
    const bina = await as('bina').get(`/student/quizzes/${id}`);
    expect(bina.body.state).toBe('NOT_STARTED');
    expect(bina.body.answers).toEqual([]);
    expect(bina.body.score).toBeNull();
  });

  it('two submits at once record one attempt', async () => {
    const { id, questions } = await published();
    const body = { answers: [{ questionId: questions[0]!.id, choice: 0 }] };
    const results = await Promise.all([
      as('bina').post(`/student/quizzes/${id}/submit`, body),
      as('bina').post(`/student/quizzes/${id}/submit`, body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.quizAttempt.count({ where: { quizId: id } })).toBe(1);
  });

  it('rejects answers to another quiz and after closing', async () => {
    const { id } = await published();
    const wrong = await as('amal').put(`/student/quizzes/${id}/answers`, {
      answers: [{ questionId: randomUUID(), choice: 0 }],
    });
    expect(wrong.status).toBe(422);
    await prisma.quiz.update({ where: { id }, data: { closesAt: new Date(Date.now() - 60_000) } });
    const late = await as('amal').post(`/student/quizzes/${id}/submit`, { answers: [] });
    expect(late.status).toBe(409);
    const list = await as('amal').get(`/student/courses/${courseId}/quizzes`);
    expect(list.body.find((q: { id: string }) => q.id === id).open).toBe(false);
  });

  it('a quiz with only choice questions is graded on submit', async () => {
    const c = await as('teacher').post(
      `/teacher/courses/${courseId}/quizzes`,
      quiz({
        questions: [
          { type: 'CHOICE', prompt: 'p', options: ['a', 'b'], correctOption: 0, marks: 1 },
        ],
      }),
    );
    await as('teacher').post(`/teacher/quizzes/${c.body.id}/publish`);
    const d = await as('teacher').get(`/teacher/quizzes/${c.body.id}`);
    await as('amal').post(`/student/quizzes/${c.body.id}/submit`, {
      answers: [{ questionId: d.body.questionList[0].id, choice: 0 }],
    });
    const rows = await as('teacher').get(`/teacher/quizzes/${c.body.id}/attempts`);
    const r = rows.body.find((x: { attemptId: string | null }) => x.attemptId);
    expect(r.grading).toBe('GRADED');
    expect(r.score).toBe(1);
  });
});
