import type { StudentSubmissionItem } from '@ailab/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * My submissions: one list of the student's own assignments and lab code, each with its
 * stage, marks and feedback only where the student may already see them.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
const tokens: Record<'amal' | 'bina' | 'teacher', string> = {} as never;
const ids: Record<string, string> = {};

const day = (n: number) => new Date(Date.now() + n * 864e5);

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
      number: 2,
      label: 'Semester 2',
      startsOn: day(-60),
      endsOn: day(60),
    },
  });
  const teacher = await fx.makeUser({ role: 'TEACHER' });
  const amal = await fx.makeUser({ role: 'STUDENT' });
  const bina = await fx.makeUser({ role: 'STUDENT' });
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'SB1',
      title: 'Submissions',
      status: 'PUBLISHED',
      staff: { create: { userId: teacher.id } },
      enrolments: { create: [{ userId: amal.id }, { userId: bina.id }] },
    },
  });
  // A course amal withdrew from: old work there is not listed.
  const dropped = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'SB2',
      title: 'Dropped',
      status: 'PUBLISHED',
      enrolments: { create: [{ userId: amal.id, status: 'WITHDRAWN' }] },
    },
  });
  const section = async (courseId: string) =>
    prisma.courseSection.create({
      data: { courseId, title: 'Unit 1', position: 1, status: 'PUBLISHED' },
    });
  const s1 = await section(course.id);
  const s2 = await section(dropped.id);
  let pos = 0;
  const assignment = async (courseId: string, sectionId: string, title: string) =>
    (
      await prisma.activity.create({
        data: {
          courseId,
          sectionId,
          type: 'ASSIGNMENT',
          title,
          position: ++pos,
          status: 'PUBLISHED',
          assignment: {
            create: {
              instructions: 'x',
              opensAt: day(-5),
              dueAt: day(2),
              cutoffAt: day(2),
              maxMarks: 20,
            },
          },
        },
      })
    ).id;
  const experiment = async (title: string, number: number) =>
    (
      await prisma.activity.create({
        data: {
          courseId: course.id,
          sectionId: s1.id,
          type: 'EXPERIMENT',
          title,
          position: ++pos,
          status: 'PUBLISHED',
          experiment: {
            create: {
              number,
              aim: 'a',
              theory: '',
              algorithm: '',
              expectedOutput: '',
              starterCode: '',
              dueAt: day(7),
              maxMarks: 10,
            },
          },
        },
      })
    ).id;
  ids.draft = await assignment(course.id, s1.id, 'Draft essay');
  ids.graded = await assignment(course.id, s1.id, 'Graded essay');
  ids.unreleased = await assignment(course.id, s1.id, 'Marked not released');
  ids.returned = await assignment(course.id, s1.id, 'Returned essay');
  ids.untouched = await assignment(course.id, s1.id, 'Untouched');
  ids.droppedAsg = await assignment(dropped.id, s2.id, 'Old course essay');
  ids.verified = await experiment('Sorting', 1);
  ids.correction = await experiment('Searching', 2);
  ids.coding = await experiment('Stacks', 3);

  await prisma.submission.create({
    data: {
      assignmentId: ids.draft,
      studentId: amal.id,
      draftBody: 'half done',
      draftSavedAt: new Date(),
    },
  });
  const sub = async (
    assignmentId: string,
    status: 'GRADED' | 'RELEASED' | 'RETURNED',
    review?: { action: 'GRADE' | 'RETURN'; score?: number; feedback: string; released: boolean },
  ) => {
    const s = await prisma.submission.create({
      data: {
        assignmentId,
        studentId: amal.id,
        status,
        currentVersionNo: 1,
        lastSubmittedAt: day(-1),
        versions: { create: { versionNo: 1, textBody: 'work' } },
      },
      include: { versions: true },
    });
    if (review)
      await prisma.submissionReview.create({
        data: {
          submissionId: s.id,
          versionId: s.versions[0]!.id,
          reviewerId: teacher.id,
          action: review.action,
          score: review.score ?? null,
          feedback: review.feedback,
          releasedAt: review.released ? new Date() : null,
        },
      });
  };
  await sub(ids.graded, 'RELEASED', {
    action: 'GRADE',
    score: 17,
    feedback: 'Well argued.',
    released: true,
  });
  await sub(ids.unreleased, 'GRADED', {
    action: 'GRADE',
    score: 5,
    feedback: 'Secret until release',
    released: false,
  });
  await sub(ids.returned, 'RETURNED', {
    action: 'RETURN',
    feedback: 'Add references.',
    released: true,
  });
  await prisma.submission.create({
    data: {
      assignmentId: ids.droppedAsg,
      studentId: amal.id,
      status: 'SUBMITTED',
      currentVersionNo: 1,
      lastSubmittedAt: day(-3),
      versions: { create: { versionNo: 1, textBody: 'old' } },
    },
  });
  const lab = async (
    experimentId: string,
    status: 'VERIFIED' | 'CORRECTION_REQUESTED',
    comment: string,
    marks: number | null,
  ) => {
    const l = await prisma.labSubmission.create({
      data: {
        experimentId,
        studentId: amal.id,
        status,
        currentVersionNo: 1,
        marks,
        verifiedAt: status === 'VERIFIED' ? new Date() : null,
        versions: { create: { versionNo: 1, code: 'print(1)' } },
      },
      include: { versions: true },
    });
    await prisma.labReview.create({
      data: {
        labSubmissionId: l.id,
        versionId: l.versions[0]!.id,
        reviewerId: teacher.id,
        decision: status === 'VERIFIED' ? 'VERIFY' : 'CORRECTION',
        comment,
        marks,
      },
    });
  };
  await lab(ids.verified, 'VERIFIED', 'Clean code.', 9);
  await lab(ids.correction, 'CORRECTION_REQUESTED', 'Handle empty input.', null);
  await prisma.codeWork.create({
    data: {
      experimentId: ids.coding,
      studentId: amal.id,
      code: 'def push(): pass',
      status: 'IN_PROGRESS',
    },
  });
  // Bina's work must never show in amal's list.
  await prisma.submission.create({
    data: {
      assignmentId: ids.untouched,
      studentId: bina.id,
      status: 'SUBMITTED',
      currentVersionNo: 1,
      lastSubmittedAt: new Date(),
      versions: { create: { versionNo: 1, textBody: 'bina' } },
    },
  });

  for (const [k, u] of Object.entries({ amal, bina, teacher })) {
    const res = await http()
      .post('/v1/auth/login')
      .send({ identifier: u.username, password: TEST_PASSWORD });
    tokens[k as keyof typeof tokens] = res.body.accessToken;
  }
});
afterAll(async () => {
  await app?.close();
});

const list = async (who: keyof typeof tokens) => {
  const res = await http()
    .get('/v1/student/submissions')
    .set('authorization', `Bearer ${tokens[who]}`);
  return res;
};

describe('student submissions', () => {
  it('lists own assignments and lab work with stage, marks and feedback', async () => {
    const res = await list('amal');
    expect(res.status).toBe(200);
    const items = res.body as StudentSubmissionItem[];
    const by = (id: string) => items.find((x) => x.id === id);

    expect(by(ids.draft!)).toMatchObject({
      kind: 'ASSIGNMENT',
      stage: 'DRAFT',
      status: 'Draft',
      submittedAt: null,
    });
    expect(by(ids.graded!)).toMatchObject({
      stage: 'COMPLETED',
      status: 'Graded',
      marks: 17,
      maxMarks: 20,
      feedback: 'Well argued.',
    });
    expect(by(ids.returned!)).toMatchObject({
      stage: 'RETURNED',
      status: 'Returned',
      feedback: 'Add references.',
    });
    expect(by(ids.verified!)).toMatchObject({
      kind: 'LAB',
      stage: 'COMPLETED',
      status: 'Verified',
      marks: 9,
      feedback: 'Clean code.',
    });
    expect(by(ids.correction!)).toMatchObject({ stage: 'RETURNED', status: 'Correction required' });
    expect(by(ids.coding!)).toMatchObject({ kind: 'LAB', stage: 'DRAFT', status: 'In progress' });
  });

  it('hides unreleased marks and feedback', async () => {
    const items = (await list('amal')).body as StudentSubmissionItem[];
    const x = items.find((i) => i.id === ids.unreleased)!;
    expect(x).toMatchObject({
      stage: 'IN_REVIEW',
      status: 'Under review',
      marks: null,
      feedback: null,
    });
    expect(JSON.stringify(items)).not.toContain('Secret until release');
  });

  it('never shows untouched work, other students, or dropped courses', async () => {
    const items = (await list('amal')).body as StudentSubmissionItem[];
    expect(items.find((i) => i.id === ids.untouched)).toBeUndefined();
    expect(items.find((i) => i.id === ids.droppedAsg)).toBeUndefined();
    const bina = (await list('bina')).body as StudentSubmissionItem[];
    expect(bina.map((i) => i.id)).toEqual([ids.untouched]);
  });

  it('is for students only', async () => {
    expect((await list('teacher')).status).toBe(403);
  });
});
