import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * A teacher sets a class up from nothing and the student side follows: create (draft, hidden),
 * the HOD enrols (one by one or a batch; teachers can't), publish (students see it and are told), PDF notes and paper
 * PDFs (readable only once published), editing and deleting, weekly sessions, archive.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

type Who = 'teacher' | 'colleague' | 'student' | 'batchmate' | 'stranger' | 'hod';
const tokens = {} as Record<Who, string>;
const ids = {} as Record<Who, string>;
let departmentId: string;
let semesterId: string;
let batchId: string;
let courseId: string;
let sectionId: string;

const DAY = 864e5;
const at = (ms: number) => new Date(Date.now() + ms);
const pdf = (t = 'notes') => Buffer.from(`%PDF-1.4\n% ${t}\n%%EOF\n`);

async function login(username: string) {
  const res = await http()
    .post('/v1/auth/login')
    .send({ identifier: username, password: TEST_PASSWORD });
  return res.body.accessToken as string;
}

const as = (who: Who) => {
  const auth = <T extends { set: (k: string, v: string) => T }>(r: T) =>
    r.set('authorization', `Bearer ${tokens[who]}`);
  return {
    get: (path: string) => auth(http().get(`/v1${path}`)),
    post: (path: string) => auth(http().post(`/v1${path}`)),
    put: (path: string) => auth(http().put(`/v1${path}`)),
    patch: (path: string) => auth(http().patch(`/v1${path}`)),
    delete: (path: string) => auth(http().delete(`/v1${path}`)),
    upload: (purpose: string, body: Buffer, name = 'Unit 1.pdf') =>
      auth(
        http()
          .post(`/v1/files?purpose=${purpose}`)
          .set('content-type', 'application/pdf')
          .set('x-file-name', encodeURIComponent(name)),
      ).send(body),
  };
};

const seesCourse = async (who: Who) =>
  ((await as(who).get('/student/courses')).body as { id: string }[]).some((c) => c.id === courseId);

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  const fx = await makeInstitution(prisma);
  departmentId = fx.department.id;
  const year = await prisma.academicYear.create({
    data: {
      institutionId: fx.institution.id,
      label: `2026-${randomUUID().slice(0, 4)}`,
      startsOn: at(-200 * DAY),
      endsOn: at(160 * DAY),
    },
  });
  semesterId = (
    await prisma.semester.create({
      data: {
        academicYearId: year.id,
        number: 5,
        label: 'Semester 5',
        startsOn: at(-30 * DAY),
        endsOn: at(90 * DAY),
        status: 'ACTIVE',
      },
    })
  ).id;
  const program = await prisma.program.create({
    data: {
      departmentId,
      name: 'B.Tech CE',
      code: `CE${randomUUID().slice(0, 4)}`,
      level: 'UNDERGRADUATE',
      durationSemesters: 8,
    },
  });
  batchId = (
    await prisma.batch.create({
      data: { programId: program.id, label: '2024', currentSemester: 5 },
    })
  ).id;
  const [teacher, colleague, student, batchmate, stranger, hod] = await Promise.all([
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'TEACHER' }),
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ role: 'STUDENT' }),
    fx.makeUser({ departmentAdminOf: departmentId }),
  ]);
  Object.assign(ids, {
    teacher: teacher.id,
    colleague: colleague.id,
    student: student.id,
    batchmate: batchmate.id,
    stranger: stranger.id,
    hod: hod.id,
  });
  await prisma.studentProfile.createMany({
    data: [
      { userId: student.id, registrationNo: 'CM-01', institutionId: fx.institution.id, batchId },
      { userId: batchmate.id, registrationNo: 'CM-02', institutionId: fx.institution.id, batchId },
      { userId: stranger.id, registrationNo: 'CM-03', institutionId: fx.institution.id },
    ],
  });
  for (const [who, u] of Object.entries({ teacher, colleague, student, batchmate, stranger, hod }))
    tokens[who as Who] = await login(u.username);
});
afterAll(async () => {
  await app?.close();
});

describe('setting up a class', () => {
  it('offers the open semesters and departments', async () => {
    const res = await as('teacher').get('/teacher/class-options');
    expect(res.status).toBe(200);
    expect(res.body.semesters.map((s: { id: string }) => s.id)).toContain(semesterId);
    expect(res.body.departments.map((d: { id: string }) => d.id)).toContain(departmentId);
    expect((await as('student').get('/teacher/class-options')).status).toBe(403);
  });

  it('creates a draft class the creator teaches and students cannot see', async () => {
    const bad = await as('teacher')
      .post('/teacher/classes')
      .send({ code: 'os', title: 'x', departmentId, semesterId });
    expect(bad.status).toBe(422);

    const res = await as('teacher').post('/teacher/classes').send({
      code: 'CM301',
      title: 'Operating Systems',
      description: 'Processes, memory and files.',
      credits: 4,
      kind: 'THEORY',
      tint: 'blue',
      departmentId,
      semesterId,
    });
    expect(res.status).toBe(201);
    courseId = res.body.id;

    const again = await as('colleague')
      .post('/teacher/classes')
      .send({ code: 'CM301', title: 'Another', departmentId, semesterId });
    expect(again.status).toBe(422);

    const overview = await as('teacher').get(`/teacher/classes/${courseId}`);
    expect(overview.body.role).toBe('TEACHER');
    expect(overview.body.course.status).toBe('DRAFT');
    const list = await as('teacher').get('/teacher/classes');
    expect(list.body.find((c: { id: string }) => c.id === courseId)?.status).toBe('DRAFT');
    expect((await as('colleague').get(`/teacher/classes/${courseId}`)).status).toBe(404);
  });

  it('teachers cannot enrol or remove students', async () => {
    const refused = [
      await as('teacher').get(`/teacher/classes/${courseId}/candidates?q=CM-0`),
      await as('teacher')
        .post(`/teacher/classes/${courseId}/enrolments`)
        .send({ studentIds: [ids.student] }),
      await as('teacher').delete(`/teacher/classes/${courseId}/enrolments/${ids.student}`),
    ];
    for (const r of refused) expect(r.status).toBe(403);
    expect(await prisma.courseEnrolment.count({ where: { courseId } })).toBe(0);
  });

  it('the HOD enrols students one by one and by batch, without duplicates', async () => {
    const one = await as('hod')
      .post(`/admin/courses/${courseId}/enrolments`)
      .send({ studentIds: [ids.student] });
    expect(one.status).toBe(200);
    expect(one.body).toMatchObject({ added: 1, alreadyEnrolled: 0 });

    const batch = await as('hod').post(`/admin/courses/${courseId}/enrolments`).send({ batchId });
    expect(batch.body).toMatchObject({ added: 1, alreadyEnrolled: 1 });

    const notStudent = await as('hod')
      .post(`/admin/courses/${courseId}/enrolments`)
      .send({ studentIds: [ids.colleague] });
    expect(notStudent.status).toBe(422);

    // Still a draft: enrolled students don't see it, and nobody was told.
    expect(await seesCourse('student')).toBe(false);
    expect(
      await prisma.notification.count({ where: { userId: ids.student, type: 'course' } }),
    ).toBe(0);
  });

  it('publishing shows the class to enrolled students and tells them', async () => {
    sectionId = (
      await as('teacher').post(`/teacher/classes/${courseId}/modules`).send({ title: 'Processes' })
    ).body.id;
    // Content published while the class is a draft doesn't notify anyone yet.
    await as('teacher')
      .post(`/teacher/classes/${courseId}/resources`)
      .send({ sectionId, title: 'Welcome', kind: 'PAGE', body: 'Read me first.' });
    expect(await prisma.notification.count({ where: { userId: ids.student } })).toBe(0);
    const res = await as('teacher')
      .patch(`/teacher/classes/${courseId}`)
      .send({ status: 'PUBLISHED' });
    expect(res.status).toBe(200);
    expect(await seesCourse('student')).toBe(true);
    expect(await seesCourse('batchmate')).toBe(true);
    expect(await seesCourse('stranger')).toBe(false);
    expect(
      await prisma.notification.count({ where: { userId: ids.student, type: 'course' } }),
    ).toBe(1);
    const detail = await as('student').get(`/student/courses/${courseId}`);
    expect(detail.body.modules.map((m: { title: string }) => m.title)).toEqual(['Processes']);
  });

  it('edits details; only the course teacher can', async () => {
    const res = await as('teacher')
      .patch(`/teacher/classes/${courseId}`)
      .send({ title: 'Operating Systems I', credits: 3 });
    expect(res.status).toBe(200);
    expect((await as('student').get(`/student/courses/${courseId}`)).body.title).toBe(
      'Operating Systems I',
    );
    expect(
      (await as('colleague').patch(`/teacher/classes/${courseId}`).send({ title: 'Mine' })).status,
    ).toBe(404);
  });

  it('withdrawing a student hides the class from them and keeps the record', async () => {
    const res = await as('hod')
      .put(`/admin/courses/${courseId}/enrolments/${ids.batchmate}`)
      .send({ status: 'WITHDRAWN' });
    expect(res.status).toBe(204);
    expect(await seesCourse('batchmate')).toBe(false);
    const row = await prisma.courseEnrolment.findFirst({
      where: { courseId, userId: ids.batchmate },
    });
    expect(row?.status).toBe('WITHDRAWN');
    // Adding them back restores the same enrolment.
    await as('hod')
      .post(`/admin/courses/${courseId}/enrolments`)
      .send({ studentIds: [ids.batchmate] });
    expect(await seesCourse('batchmate')).toBe(true);
  });
});

describe('PDF notes', () => {
  let noteId: string;
  let fileId: string;

  it('only teachers upload course files', async () => {
    expect((await as('student').upload('note', pdf())).status).toBe(403);
  });

  it('a draft note and its PDF stay hidden until published', async () => {
    const up = await as('teacher').upload('note', pdf('unit 1'), 'Unit 1 notes.pdf');
    expect(up.status).toBe(201);
    fileId = up.body.id;
    const res = await as('teacher')
      .post(`/teacher/classes/${courseId}/resources`)
      .send({ sectionId, title: 'Unit 1 notes', kind: 'FILE', fileId, publish: false });
    expect(res.status).toBe(201);
    noteId = res.body.id;

    expect((await as('student').get(`/student/resources/${noteId}`)).status).toBe(404);
    expect((await as('student').get(`/files/${fileId}`)).status).toBe(404);
    // The same upload can't be attached twice.
    const twice = await as('teacher')
      .post(`/teacher/classes/${courseId}/resources`)
      .send({ sectionId, title: 'Copy', kind: 'FILE', fileId });
    expect(twice.status).toBe(422);
  });

  it('published, students can read and download it', async () => {
    await as('teacher').patch(`/teacher/activities/${noteId}`).send({ status: 'PUBLISHED' });
    const r = await as('student').get(`/student/resources/${noteId}`);
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe('FILE');
    expect(r.body.file.id).toBe(fileId);
    const f = await as('student').get(`/files/${fileId}`);
    expect(f.status).toBe(200);
    expect(f.headers['content-type']).toContain('application/pdf');
    expect((await as('stranger').get(`/files/${fileId}`)).status).toBe(404);
  });

  it('replacing the PDF and renaming shows up for students', async () => {
    const up = await as('teacher').upload('note', pdf('unit 1 v2'), 'Unit 1 v2.pdf');
    const res = await as('teacher')
      .patch(`/teacher/resources/${noteId}`)
      .send({ title: 'Unit 1 notes (revised)', fileId: up.body.id });
    expect(res.status).toBe(200);
    const r = await as('student').get(`/student/resources/${noteId}`);
    expect(r.body.title).toBe('Unit 1 notes (revised)');
    expect(r.body.file.id).toBe(up.body.id);
    const t = await as('teacher').get(`/teacher/resources/${noteId}`);
    expect(t.body.file.filename).toBe('Unit 1 v2.pdf');
  });

  it('a reading nobody has finished can be deleted; one they have cannot', async () => {
    await as('student').post(`/student/resources/${noteId}/complete`);
    const blocked = await as('teacher').delete(`/teacher/activities/${noteId}`);
    expect(blocked.status).toBe(409);

    const page = await as('teacher')
      .post(`/teacher/classes/${courseId}/resources`)
      .send({ sectionId, title: 'Scratch', kind: 'PAGE', body: 'Draft text' });
    expect((await as('teacher').delete(`/teacher/activities/${page.body.id}`)).status).toBe(200);
    expect((await as('student').get(`/student/resources/${page.body.id}`)).status).toBe(404);
  });

  it('a module can be deleted only when empty', async () => {
    expect((await as('teacher').delete(`/teacher/modules/${sectionId}`)).status).toBe(409);
    const empty = await as('teacher')
      .post(`/teacher/classes/${courseId}/modules`)
      .send({ title: 'Spare' });
    expect((await as('teacher').delete(`/teacher/modules/${empty.body.id}`)).status).toBe(200);
  });
});

describe('question papers', () => {
  it('a scanned paper is readable by students once published, and editable', async () => {
    const up = await as('teacher').upload('paper', pdf('internal 1'), 'Internal 1.pdf');
    const res = await as('teacher').post(`/teacher/classes/${courseId}/papers`).send({
      title: 'Internal test 1',
      kind: 'INTERNAL',
      heldOn: '2026-09-15',
      durationMinutes: 90,
      maxMarks: 50,
      fileId: up.body.id,
    });
    expect(res.status).toBe(201);
    const p = await as('student').get(`/student/papers/${res.body.id}`);
    expect(p.status).toBe(200);
    expect(p.body.file.id).toBe(up.body.id);
    expect((await as('student').get(`/files/${up.body.id}`)).status).toBe(200);

    const edit = await as('teacher').put(`/teacher/papers/${res.body.id}`).send({
      title: 'Internal test 1 (2026)',
      kind: 'INTERNAL',
      heldOn: '2026-09-15',
      durationMinutes: 90,
      maxMarks: 50,
      body: 'Answer any five.',
      fileId: up.body.id,
    });
    expect(edit.status).toBe(200);
    const after = await as('student').get(`/student/papers/${res.body.id}`);
    expect(after.body.title).toBe('Internal test 1 (2026)');
    expect(after.body.body).toBe('Answer any five.');

    expect((await as('teacher').delete(`/teacher/papers/${res.body.id}`)).status).toBe(200);
    expect((await as('student').get(`/student/papers/${res.body.id}`)).status).toBe(404);
  });

  it('needs either the questions or a PDF', async () => {
    const res = await as('teacher').post(`/teacher/classes/${courseId}/papers`).send({
      title: 'Empty',
      kind: 'MODEL',
      heldOn: '2026-10-01',
      durationMinutes: 180,
      maxMarks: 100,
    });
    expect(res.status).toBe(422);
  });
});

describe('experiments and assignments', () => {
  let expId: string;
  let asgId: string;

  it('edits an experiment, its tests, viva and practice quiz; a new date notifies', async () => {
    const res = await as('teacher')
      .post(`/teacher/classes/${courseId}/experiments`)
      .send({
        sectionId,
        title: 'Round robin',
        aim: 'Simulate round robin scheduling.',
        language: 'python',
        dueAt: at(7 * DAY).toISOString(),
        maxMarks: 10,
        testCases: [{ input: '', expectedOutput: '1', hidden: false }],
        viva: [{ q: 'What is a time quantum?', a: 'The slice each process gets.' }],
      });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expId = res.body.id;
    const before = await prisma.notification.count({
      where: { userId: ids.student, type: 'deadline' },
    });

    const got = (await as('teacher').get(`/teacher/experiments/${expId}`)).body;
    expect(got.viva).toHaveLength(1);
    const put = await as('teacher')
      .put(`/teacher/experiments/${expId}`)
      .send({
        ...got,
        title: 'Round robin scheduling',
        dueAt: at(10 * DAY).toISOString(),
        testCases: [
          { input: '', expectedOutput: '1', hidden: false },
          { input: '3', expectedOutput: '6', hidden: true },
        ],
        quiz: [{ q: 'Round robin is…', options: ['Preemptive', 'Not'], answer: 0, why: '' }],
      });
    expect(put.status).toBe(200);

    const e = await prisma.experiment.findUniqueOrThrow({
      where: { activityId: expId },
      include: { testCases: true },
    });
    expect(e.testCases).toHaveLength(2);
    expect(e.practiceQuiz).toEqual([
      { q: 'Round robin is…', options: ['Preemptive', 'Not'], answer: 0, why: '' },
    ]);
    expect((await as('student').get(`/student/experiments/${expId}`)).body.title).toBe(
      'Round robin scheduling',
    );
    expect(
      await prisma.notification.count({ where: { userId: ids.student, type: 'deadline' } }),
    ).toBe(before + 1);

    const badQuiz = await as('teacher')
      .put(`/teacher/experiments/${expId}`)
      .send({ ...got, quiz: [{ q: 'x', options: ['a', 'b'], answer: 5 }] });
    expect(badQuiz.status).toBe(422);
  });

  it('edits an assignment; marks cannot drop below a grade given', async () => {
    const res = await as('teacher')
      .post('/teacher/assignments')
      .send({
        courseId,
        sectionId,
        title: 'Scheduling problems',
        dueAt: at(5 * DAY).toISOString(),
        maxMarks: 20,
        questions: { kind: 'TEXT', text: 'Solve 1 to 5.' },
      });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    asgId = res.body.id;

    const edit = await as('teacher')
      .patch(`/teacher/assignments/${asgId}`)
      .send({ instructions: 'Solve 1 to 6.', maxMarks: 25, dueAt: at(6 * DAY).toISOString() });
    expect(edit.status).toBe(200);
    const a = await as('student').get(`/student/assignments/${asgId}`);
    expect(a.body.maxMarks).toBe(25);

    // Hand in and get 22: marks can't go below that now.
    await as('student').post(`/student/assignments/${asgId}/submit`).send({ body: 'My answers' });
    const sub = await prisma.submission.findFirstOrThrow({
      where: { assignmentId: asgId },
      include: { versions: true },
    });
    await prisma.submissionReview.create({
      data: {
        submissionId: sub.id,
        versionId: sub.versions[0]!.id,
        reviewerId: ids.teacher,
        action: 'GRADE',
        score: 22,
      },
    });
    const low = await as('teacher').patch(`/teacher/assignments/${asgId}`).send({ maxMarks: 20 });
    expect(low.status).toBe(422);
    // And with work handed in, it can't be deleted.
    expect((await as('teacher').delete(`/teacher/activities/${asgId}`)).status).toBe(409);
  });
});

describe('sessions', () => {
  it('repeats weekly and cancels only untaken sessions', async () => {
    const start = at(2 * DAY);
    const res = await as('teacher')
      .post(`/teacher/classes/${courseId}/sessions`)
      .send({
        kind: 'LECTURE',
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 3600e3).toISOString(),
        repeatWeeks: 4,
      });
    expect(res.status).toBe(201);
    expect(res.body.ids).toHaveLength(4);
    const rows = await prisma.classSession.findMany({
      where: { id: { in: res.body.ids } },
      orderBy: { startsAt: 'asc' },
    });
    expect(rows[3]!.startsAt.getTime() - rows[0]!.startsAt.getTime()).toBe(21 * DAY);

    const cal = await as('student').get(
      `/student/calendar?from=${at(0).toISOString()}&to=${at(30 * DAY).toISOString()}`,
    );
    expect(cal.status).toBe(200);

    // Moving an upcoming session tells the class.
    const before = await prisma.notification.count({
      where: { userId: ids.student, type: 'schedule' },
    });
    const moved = new Date(rows[1]!.startsAt.getTime() + 2 * 3600e3);
    const patch = await as('teacher')
      .patch(`/teacher/sessions/${rows[1]!.id}`)
      .send({
        kind: 'LAB',
        room: 'Lab 2',
        startsAt: moved.toISOString(),
        endsAt: new Date(moved.getTime() + 3600e3).toISOString(),
      });
    expect(patch.status).toBe(200);
    const row = await prisma.classSession.findUniqueOrThrow({ where: { id: rows[1]!.id } });
    expect(row).toMatchObject({ kind: 'LAB', room: 'Lab 2' });
    expect(row.startsAt.getTime()).toBe(moved.getTime());
    expect(
      await prisma.notification.count({ where: { userId: ids.student, type: 'schedule' } }),
    ).toBe(before + 1);
    const bad = await as('teacher')
      .patch(`/teacher/sessions/${rows[1]!.id}`)
      .send({ kind: 'LAB', startsAt: moved.toISOString(), endsAt: moved.toISOString() });
    expect(bad.status).toBe(422);

    expect((await as('teacher').delete(`/teacher/sessions/${rows[3]!.id}`)).status).toBe(200);
    await prisma.classSession.update({ where: { id: rows[0]!.id }, data: { takenAt: new Date() } });
    expect((await as('teacher').delete(`/teacher/sessions/${rows[0]!.id}`)).status).toBe(409);
  });
});

describe('who hears about what', () => {
  const count = (type: string) =>
    prisma.notification.count({ where: { userId: ids.student, type } });

  it('a draft experiment published later is announced', async () => {
    const res = await as('teacher')
      .post(`/teacher/classes/${courseId}/experiments`)
      .send({
        sectionId,
        title: 'FCFS',
        aim: 'Simulate first come, first served.',
        language: 'python',
        dueAt: at(9 * DAY).toISOString(),
        maxMarks: 10,
        testCases: [{ input: '', expectedOutput: '1', hidden: false }],
        publish: false,
      });
    const before = await count('assignment');
    await as('teacher').patch(`/teacher/activities/${res.body.id}`).send({ status: 'PUBLISHED' });
    expect(await count('assignment')).toBe(before + 1);
  });

  it('nothing in a draft module is announced until the module opens', async () => {
    const mod = (
      await as('teacher')
        .post(`/teacher/classes/${courseId}/modules`)
        .send({ title: 'Memory', publish: false })
    ).body.id;
    const [a0, r0] = [await count('assignment'), await count('resource')];
    await as('teacher')
      .post('/teacher/assignments')
      .send({
        courseId,
        sectionId: mod,
        title: 'Paging exercise',
        dueAt: at(8 * DAY).toISOString(),
        maxMarks: 10,
        questions: { kind: 'TEXT', text: 'Translate these addresses.' },
      });
    await as('teacher')
      .post(`/teacher/classes/${courseId}/resources`)
      .send({ sectionId: mod, title: 'Paging', kind: 'PAGE', body: 'Pages and frames.' });
    expect([await count('assignment'), await count('resource')]).toEqual([a0, r0]);

    await as('teacher').patch(`/teacher/modules/${mod}`).send({ status: 'PUBLISHED' });
    expect(await count('resource')).toBe(r0 + 1);
    const detail = await as('student').get(`/student/courses/${courseId}`);
    expect(detail.body.modules.some((m: { title: string }) => m.title === 'Memory')).toBe(true);
  });
});

describe('announcements', () => {
  it('can be edited after posting; students see the new text marked edited', async () => {
    const post = await as('teacher')
      .post(`/teacher/classes/${courseId}/announcements`)
      .send({ title: 'Lab moved', body: 'Lab is in room 4 on Friday.' });
    expect(post.status).toBe(201);
    const sent = await prisma.notification.count({
      where: { userId: ids.student, type: 'announcement' },
    });

    const res = await as('teacher')
      .patch(`/teacher/announcements/${post.body.id}`)
      .send({ title: 'Lab moved', body: 'Lab is in room 5 on Friday.' });
    expect(res.status).toBe(200);

    const detail = await as('student').get(`/student/courses/${courseId}`);
    const a = detail.body.announcements.find((x: { id: string }) => x.id === post.body.id);
    expect(a.body).toBe('Lab is in room 5 on Friday.');
    expect(a.editedAt).toEqual(expect.any(String));
    // Editing doesn't send it again.
    expect(
      await prisma.notification.count({ where: { userId: ids.student, type: 'announcement' } }),
    ).toBe(sent);

    const list = await as('teacher').get(`/teacher/classes/${courseId}/announcements`);
    expect(list.body.items.find((x: { id: string }) => x.id === post.body.id).editedAt).toBe(
      a.editedAt,
    );
    expect(
      (
        await as('colleague')
          .patch(`/teacher/announcements/${post.body.id}`)
          .send({ title: 'Mine', body: 'Mine' })
      ).status,
    ).toBe(404);
    expect(
      (
        await as('teacher')
          .patch(`/teacher/announcements/${post.body.id}`)
          .send({ title: 'Lab moved', body: '' })
      ).status,
    ).toBe(422);
  });
});

describe('ordering', () => {
  const moduleTitles = async () =>
    (
      (await as('student').get(`/student/courses/${courseId}`)).body.modules as { title: string }[]
    ).map((m) => m.title);

  it('reorders modules, and students see the new order', async () => {
    const c = await as('teacher').get(`/teacher/classes/${courseId}/content`);
    const ids = (c.body.modules as { id: string }[]).map((m) => m.id);
    const reversed = [...ids].reverse();
    const res = await as('teacher')
      .put(`/teacher/classes/${courseId}/modules/order`)
      .send({ ids: reversed });
    expect(res.status).toBe(200);
    const after = await as('teacher').get(`/teacher/classes/${courseId}/content`);
    expect(after.body.modules.map((m: { id: string }) => m.id)).toEqual(reversed);
    expect(after.body.modules.map((m: { position: number }) => m.position)).toEqual(
      reversed.map((_, i) => i + 1),
    );
    expect(await moduleTitles()).toEqual(['Memory', 'Processes']);

    // A partial or repeated list is refused.
    const bad = await as('teacher')
      .put(`/teacher/classes/${courseId}/modules/order`)
      .send({ ids: [ids[0], ids[0]] });
    expect(bad.status).toBe(422);
  });

  it('reorders items in a module and moves them between modules', async () => {
    const c = await as('teacher').get(`/teacher/classes/${courseId}/content`);
    type M = { id: string; title: string; activities: { id: string; title: string }[] };
    const mods = c.body.modules as M[];
    const processes = mods.find((m) => m.title === 'Processes')!;
    const memory = mods.find((m) => m.title === 'Memory')!;
    const ids = processes.activities.map((a) => a.id);
    expect(ids.length).toBeGreaterThan(1);

    const reversed = [...ids].reverse();
    expect(
      (await as('teacher').put(`/teacher/modules/${processes.id}/order`).send({ ids: reversed }))
        .status,
    ).toBe(200);
    const student = await as('student').get(`/student/courses/${courseId}`);
    const sp = (student.body.modules as M[]).find((m) => m.id === processes.id)!;
    expect(sp.activities.map((a) => a.id)).toEqual(
      reversed.filter((id) => sp.activities.some((a) => a.id === id)),
    );

    const moving = reversed[0]!;
    const res = await as('teacher')
      .post(`/teacher/activities/${moving}/move`)
      .send({ sectionId: memory.id });
    expect(res.status).toBe(201);
    const after = (await as('teacher').get(`/teacher/classes/${courseId}/content`)).body
      .modules as M[];
    expect(after.find((m) => m.id === memory.id)!.activities.at(-1)!.id).toBe(moving);
    expect(after.find((m) => m.id === processes.id)!.activities.map((a) => a.id)).toEqual(
      reversed.slice(1),
    );

    // Only within the same class.
    const other = await as('teacher')
      .post(`/teacher/activities/${moving}/move`)
      .send({ sectionId: randomUUID() });
    expect(other.status).toBe(422);
  });

  it('a published item moved out of a hidden module is announced', async () => {
    const hidden = (
      await as('teacher')
        .post(`/teacher/classes/${courseId}/modules`)
        .send({ title: 'Later', publish: false })
    ).body.id;
    const r = await as('teacher')
      .post(`/teacher/classes/${courseId}/resources`)
      .send({ sectionId: hidden, title: 'Deadlocks', kind: 'PAGE', body: 'Four conditions.' });
    const before = await prisma.notification.count({
      where: { userId: ids.student, type: 'resource' },
    });
    await as('teacher').post(`/teacher/activities/${r.body.id}/move`).send({ sectionId });
    expect(
      await prisma.notification.count({ where: { userId: ids.student, type: 'resource' } }),
    ).toBe(before + 1);
    // The emptied module can go, and the rest renumber 1..n.
    expect((await as('teacher').delete(`/teacher/modules/${hidden}`)).status).toBe(200);
    const mods = (await as('teacher').get(`/teacher/classes/${courseId}/content`)).body.modules;
    expect(mods.map((m: { position: number }) => m.position)).toEqual(
      mods.map((_: unknown, i: number) => i + 1),
    );
  });
});

describe('archiving', () => {
  it('takes the class off both sides but keeps its records', async () => {
    const res = await as('teacher')
      .patch(`/teacher/classes/${courseId}`)
      .send({ status: 'ARCHIVED' });
    expect(res.status).toBe(200);
    expect(await seesCourse('student')).toBe(false);
    const list = await as('teacher').get('/teacher/classes');
    expect(list.body.some((c: { id: string }) => c.id === courseId)).toBe(false);
    expect(await prisma.courseEnrolment.count({ where: { courseId } })).toBe(2);

    const archived = await as('teacher').get('/teacher/classes/archived');
    expect(archived.status).toBe(200);
    expect(archived.body.map((c: { id: string }) => c.id)).toContain(courseId);
  });

  it('restores as a draft, then publishing brings it back to students', async () => {
    await as('teacher').patch(`/teacher/classes/${courseId}`).send({ status: 'DRAFT' });
    const list = await as('teacher').get('/teacher/classes');
    expect(list.body.find((c: { id: string }) => c.id === courseId)?.status).toBe('DRAFT');
    expect(await seesCourse('student')).toBe(false);
    await as('teacher').patch(`/teacher/classes/${courseId}`).send({ status: 'PUBLISHED' });
    expect(await seesCourse('student')).toBe(true);
  });
});
