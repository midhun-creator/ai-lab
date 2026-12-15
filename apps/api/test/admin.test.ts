import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * The admin console: institution admins run everything, department admins (coordinators)
 * only their own department, teachers and students nothing. Covers the guard rails in
 * docs/permissions.md and the settings other modules enforce.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];

type Fx = Awaited<ReturnType<typeof makeInstitution>>;
let fx: Fx;
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const usernames: Record<string, string> = {};

const DAY = 864e5;
const day = (d: number) => new Date(Date.now() + d * DAY);
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function login(username: string, password = TEST_PASSWORD) {
  const res = await http().post('/v1/auth/login').send({ identifier: username, password });
  return res;
}
const as = (who: string) => ({
  get: (url: string) => http().get(url).set('authorization', `Bearer ${tokens[who]}`),
  post: (url: string, body: object = {}) =>
    http().post(url).set('authorization', `Bearer ${tokens[who]}`).send(body),
  put: (url: string, body: object = {}) =>
    http().put(url).set('authorization', `Bearer ${tokens[who]}`).send(body),
  patch: (url: string, body: object = {}) =>
    http().patch(url).set('authorization', `Bearer ${tokens[who]}`).send(body),
  del: (url: string) => http().delete(url).set('authorization', `Bearer ${tokens[who]}`),
});

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  fx = await makeInstitution(prisma);
  const other = await prisma.department.create({
    data: { institutionId: fx.institution.id, name: 'Electrical', code: 'EE' },
  });
  ids.ce = fx.department.id;
  ids.ee = other.id;
  const admin = await fx.makeUser({ role: 'INSTITUTION_ADMIN' });
  const admin2 = await fx.makeUser({ role: 'INSTITUTION_ADMIN' });
  const coord = await fx.makeUser({ role: 'TEACHER', departmentAdminOf: ids.ce });
  const teacher = await fx.makeUser({ role: 'TEACHER' });
  const student = await fx.makeUser({ role: 'STUDENT' });
  await prisma.staffProfile.create({
    data: {
      userId: coord.id,
      institutionId: fx.institution.id,
      employeeNo: `E-${randomUUID().slice(0, 6)}`,
      departmentId: ids.ce,
    },
  });
  await prisma.staffProfile.create({
    data: {
      userId: teacher.id,
      institutionId: fx.institution.id,
      employeeNo: `E-${randomUUID().slice(0, 6)}`,
      departmentId: ids.ce,
    },
  });
  for (const [k, u] of Object.entries({ admin, admin2, coord, teacher, student })) {
    ids[k] = u.id;
    usernames[k] = u.username;
  }
  for (const k of ['admin', 'coord', 'teacher', 'student'])
    tokens[k] = (await login(usernames[k]!)).body.accessToken;

  // Calendar and structure for the tests below.
  const year = await prisma.academicYear.create({
    data: {
      institutionId: fx.institution.id,
      label: `Y-${randomUUID().slice(0, 6)}`,
      startsOn: day(-300),
      endsOn: day(60),
      status: 'ACTIVE',
    },
  });
  ids.year = year.id;
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      number: 1,
      label: 'Odd term',
      startsOn: day(-120),
      endsOn: day(30),
      status: 'ACTIVE',
    },
  });
  ids.sem = sem.id;
  const ceProg = await prisma.program.create({
    data: {
      departmentId: ids.ce,
      name: 'Diploma in CE',
      code: 'DCE',
      level: 'DIPLOMA',
      durationSemesters: 2,
    },
  });
  const eeProg = await prisma.program.create({
    data: {
      departmentId: ids.ee,
      name: 'Diploma in EE',
      code: 'DEE',
      level: 'DIPLOMA',
      durationSemesters: 6,
    },
  });
  ids.ceProg = ceProg.id;
  ids.eeProg = eeProg.id;
  ids.ceA = (
    await prisma.batch.create({
      data: { programId: ceProg.id, label: '2025-27', section: 'A', currentSemester: 1 },
    })
  ).id;
  ids.ceB = (
    await prisma.batch.create({
      data: { programId: ceProg.id, label: '2025-27', section: 'B', currentSemester: 1 },
    })
  ).id;
  ids.eeA = (
    await prisma.batch.create({
      data: { programId: eeProg.id, label: '2025-28', section: 'A', currentSemester: 1 },
    })
  ).id;
  await prisma.studentProfile.create({
    data: {
      userId: student.id,
      institutionId: fx.institution.id,
      registrationNo: `R-${randomUUID().slice(0, 6)}`,
      batchId: ids.ceA,
    },
  });
});

afterAll(async () => {
  await app.close();
});

describe('who gets in', () => {
  it('refuses teachers and students', async () => {
    expect((await as('teacher').get('/v1/admin/overview')).status).toBe(403);
    expect((await as('student').get('/v1/admin/users')).status).toBe(403);
  });

  it('gives institution admins the whole institution and coordinators their department', async () => {
    const all = await as('admin').get('/v1/admin/overview');
    expect(all.status).toBe(200);
    expect(all.body.scope.institution).toBe(true);
    expect(all.body.departments.map((d: { code: string }) => d.code).sort()).toEqual(['CE', 'EE']);
    expect(all.body.health).not.toBeNull();

    const mine = await as('coord').get('/v1/admin/overview');
    expect(mine.body.scope.institution).toBe(false);
    expect(mine.body.departments.map((d: { code: string }) => d.code)).toEqual(['CE']);
    expect(mine.body.health).toBeNull();
  });

  it('hides other departments from a coordinator (404, not 403)', async () => {
    expect((await as('coord').get(`/v1/admin/departments/${ids.ee}`)).status).toBe(404);
    const own = await as('coord').get(`/v1/admin/departments/${ids.ce}`);
    expect(own.status).toBe(200);
    expect(own.body.coordinators.map((c: { id: string }) => c.id)).toContain(ids.coord);
  });

  it('keeps system administration to institution admins', async () => {
    expect((await as('coord').get('/v1/admin/system/health')).status).toBe(403);
    const h = await as('admin').get('/v1/admin/system/health?fresh=1');
    expect(h.status).toBe(200);
    expect(h.body.checks.find((c: { key: string }) => c.key === 'database').status).toBe('ok');
    expect(h.body.runtime.latestMigration).toBeTruthy();
  });
});

describe('departments and structure', () => {
  it('lets only institution admins create and deactivate departments', async () => {
    const body = { name: 'Mechanical', code: 'me' };
    expect((await as('coord').post('/v1/admin/departments', body)).status).toBe(403);
    const res = await as('admin').post('/v1/admin/departments', body);
    expect(res.status).toBe(201);
    const dup = await as('admin').post('/v1/admin/departments', body);
    expect(dup.status).toBe(422);
    expect(dup.body.errors[0].path).toBe('code');
    expect(
      (await as('admin').put(`/v1/admin/departments/${res.body.id}/active`, { active: false }))
        .status,
    ).toBe(204);
    const list = await as('admin').get('/v1/admin/departments');
    expect(list.body.find((d: { id: string }) => d.id === res.body.id).active).toBe(false);
  });

  it('lets a coordinator edit their department but not its code', async () => {
    const ok = await as('coord').put(`/v1/admin/departments/${ids.ce}`, {
      name: 'Computer Engg.',
      code: 'CE',
      email: 'ce@college.test',
    });
    expect(ok.status).toBe(204);
    const code = await as('coord').put(`/v1/admin/departments/${ids.ce}`, {
      name: 'Computer Engg.',
      code: 'CSE',
    });
    expect(code.status).toBe(403);
  });

  it('validates semesters against their year and each other', async () => {
    const outside = await as('admin').post('/v1/admin/semesters', {
      academicYearId: ids.year,
      number: 2,
      label: 'Even term',
      startsOn: iso(day(40)),
      endsOn: iso(day(200)),
    });
    expect(outside.status).toBe(422);
    const overlap = await as('admin').post('/v1/admin/semesters', {
      academicYearId: ids.year,
      number: 2,
      label: 'Even term',
      startsOn: iso(day(0)),
      endsOn: iso(day(50)),
    });
    expect(overlap.status).toBe(422);
    expect(overlap.body.errors.map((e: { path: string }) => e.path)).toContain('endsOn');
    expect(
      (
        await as('coord').post('/v1/admin/years', {
          label: '2030-31',
          startsOn: '2030-06-01',
          endsOn: '2031-05-31',
        })
      ).status,
    ).toBe(403);
  });

  it('keeps coordinators to classes of their own department', async () => {
    const foreign = await as('coord').post('/v1/admin/batches', {
      programId: ids.eeProg,
      label: '2026-29',
      section: 'A',
      currentSemester: 1,
    });
    expect(foreign.status).toBe(422);
    const mine = await as('coord').post('/v1/admin/batches', {
      programId: ids.ceProg,
      label: '2026-28',
      section: 'a',
      currentSemester: 1,
      advisorId: ids.teacher,
    });
    expect(mine.status).toBe(201);
    const s = await as('coord').get('/v1/admin/structure');
    expect(s.body.batches.every((b: { departmentId: string }) => b.departmentId === ids.ce)).toBe(
      true,
    );
    expect(s.body.batches.find((b: { id: string }) => b.id === mine.body.id).section).toBe('A');
    expect(s.body.canEditCalendar).toBe(false);
  });
});

describe('accounts', () => {
  let newStudent = '';

  it('creates a student and rejects duplicates field by field', async () => {
    const reg = `R-${randomUUID().slice(0, 6)}`;
    const body = {
      kind: 'STUDENT',
      fullName: 'Asha Menon',
      username: `asha${randomUUID().slice(0, 4)}`,
      email: `asha${randomUUID().slice(0, 4)}@college.test`,
      registrationNo: reg,
      batchId: ids.ceA,
    };
    const res = await as('coord').post('/v1/admin/users', body);
    expect(res.status).toBe(201);
    newStudent = res.body.id;
    const dup = await as('admin').post('/v1/admin/users', { ...body, batchId: ids.ceA });
    expect(dup.status).toBe(422);
    expect(dup.body.errors.map((e: { path: string }) => e.path).sort()).toEqual([
      'email',
      'registrationNo',
      'username',
    ]);
    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'user.created', entityId: newStudent },
    });
    expect(audit?.actorId).toBe(ids.coord);
  });

  it('stops a coordinator from reaching outside their department or granting institution admin', async () => {
    const outside = await as('coord').post('/v1/admin/users', {
      kind: 'STUDENT',
      fullName: 'Ravi K',
      username: `ravi${randomUUID().slice(0, 4)}`,
      email: `ravi${randomUUID().slice(0, 4)}@college.test`,
      registrationNo: `R-${randomUUID().slice(0, 6)}`,
      batchId: ids.eeA,
    });
    expect(outside.status).toBe(422);
    const admin = await as('coord').post('/v1/admin/users', {
      kind: 'ADMIN',
      adminScope: 'INSTITUTION',
      fullName: 'New Admin',
      username: `na${randomUUID().slice(0, 4)}`,
      email: `na${randomUUID().slice(0, 4)}@college.test`,
      employeeNo: `E-${randomUUID().slice(0, 5)}`,
      departmentId: ids.ce,
    });
    expect(admin.status).toBe(403);
    const role = await as('coord').post(`/v1/admin/users/${ids.teacher}/roles`, {
      role: 'INSTITUTION_ADMIN',
    });
    expect(role.status).toBe(403);
  });

  it('leaves every role assignment to the Main Admin, even inside the HOD’s department', async () => {
    const tries = [
      await as('coord').post(`/v1/admin/users/${ids.teacher}/roles`, {
        role: 'DEPARTMENT_ADMIN',
        departmentId: ids.ce,
      }),
      await as('coord').post(`/v1/admin/departments/${ids.ce}/coordinators`, {
        userId: ids.teacher,
      }),
      await as('coord').post('/v1/admin/users', {
        kind: 'ADMIN',
        adminScope: 'DEPARTMENT',
        fullName: 'New Hod',
        username: `nh${randomUUID().slice(0, 4)}`,
        email: `nh${randomUUID().slice(0, 4)}@college.test`,
        employeeNo: `E-${randomUUID().slice(0, 5)}`,
        departmentId: ids.ce,
      }),
    ];
    for (const r of tries) expect(r.status).toBe(403);
    const ce = await as('coord').get(`/v1/admin/departments/${ids.ce}`);
    expect(ce.body).toMatchObject({ canEdit: true, canManageCoordinators: false });
    // Teachers can be created in their department; roles are not an HOD's to give.
    const teacher = await as('coord').get(`/v1/admin/users/${ids.teacher}`);
    expect(teacher.body.can?.roles).toBe(false);
  });

  it('never lets anyone change their own status or roles', async () => {
    expect(
      (
        await as('admin').put(`/v1/admin/users/${ids.admin}/status`, {
          status: 'SUSPENDED',
          reason: 'test',
        })
      ).status,
    ).toBe(403);
    expect(
      (await as('admin').post(`/v1/admin/users/${ids.admin}/roles`, { role: 'TEACHER' })).status,
    ).toBe(403);
  });

  it('suspends with a reason, signs the person out, and reactivates', async () => {
    const stTok = (await login(usernames.student!)).body.accessToken;
    const noReason = await as('admin').put(`/v1/admin/users/${ids.student}/status`, {
      status: 'SUSPENDED',
    });
    expect(noReason.status).toBe(422);
    const res = await as('admin').put(`/v1/admin/users/${ids.student}/status`, {
      status: 'SUSPENDED',
      reason: 'Fee dues',
    });
    expect(res.status).toBe(200);
    expect(res.body.signedOut).toBeGreaterThan(0);
    const me = await http().get('/v1/me').set('authorization', `Bearer ${stTok}`);
    expect(me.status).toBeGreaterThanOrEqual(401);
    expect((await login(usernames.student!)).body.code).toBe('ACCOUNT_SUSPENDED');
    expect(
      (await as('admin').put(`/v1/admin/users/${ids.student}/status`, { status: 'ACTIVE' })).status,
    ).toBe(200);
    tokens.student = (await login(usernames.student!)).body.accessToken;
    expect(tokens.student).toBeTruthy();
  });

  it('lets an institution admin suspend another admin but not a coordinator', async () => {
    expect(
      (
        await as('coord').put(`/v1/admin/users/${ids.admin2}/status`, {
          status: 'SUSPENDED',
          reason: 'x',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await as('admin').put(`/v1/admin/users/${ids.admin2}/status`, {
          status: 'SUSPENDED',
          reason: 'Left',
        })
      ).status,
    ).toBe(200);
    expect(
      (await as('admin').put(`/v1/admin/users/${ids.admin2}/status`, { status: 'ACTIVE' })).status,
    ).toBe(200);
  });

  it('makes a teacher a coordinator as an ordinary extra role', async () => {
    const res = await as('admin').post(`/v1/admin/departments/${ids.ee}/coordinators`, {
      userId: ids.teacher,
    });
    expect(res.status).toBe(204);
    const d = await as('admin').get(`/v1/admin/users/${ids.teacher}`);
    expect(d.body.roles.sort()).toEqual(['DEPARTMENT_ADMIN', 'TEACHER']);
    expect(d.body.kind).toBe('TEACHER');
    expect(
      (await as('admin').del(`/v1/admin/departments/${ids.ee}/coordinators/${ids.teacher}`)).status,
    ).toBe(204);
  });

  it('transfers a student between classes and keeps the history', async () => {
    const res = await as('coord').post(`/v1/admin/users/${newStudent}/transfer`, {
      batchId: ids.ceB,
      reason: 'Section change',
    });
    expect(res.status).toBe(204);
    const same = await as('coord').post(`/v1/admin/users/${newStudent}/transfer`, {
      batchId: ids.ceB,
      reason: 'Again',
    });
    expect(same.status).toBe(422);
    const d = await as('coord').get(`/v1/admin/users/${newStudent}`);
    expect(d.body.batch.section).toBe('B');
    expect(d.body.transfers[0].reason).toBe('Section change');
  });

  it('removes a password so the person must use "Forgot password"', async () => {
    const res = await as('admin').post(`/v1/admin/users/${newStudent}/password-reset`);
    expect(res.status).toBe(204);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: newStudent } });
    expect(u.passwordHash).toBeNull();
  });

  it('imports all rows or none, reporting every problem', async () => {
    const tag = randomUUID().slice(0, 4);
    const row = (n: number, extra: object = {}) => ({
      fullName: `Student ${n}`,
      username: `imp${tag}${n}`,
      email: `imp${tag}${n}@college.test`,
      number: `IMP${tag}${n}`,
      batch: 'DCE/2025-27/A',
      ...extra,
    });
    const bad = await as('admin').post('/v1/admin/users/import', {
      kind: 'STUDENT',
      dryRun: false,
      rows: [row(1), row(2, { email: 'not-an-email' }), row(3, { batch: 'NOPE/1/A' }), row(1)],
    });
    expect(bad.status).toBe(200);
    expect(bad.body.created).toBe(0);
    expect(bad.body.errors.map((e: { row: number }) => e.row)).toEqual(
      expect.arrayContaining([3, 4, 5]),
    );
    expect(await prisma.user.count({ where: { username: { startsWith: `imp${tag}` } } })).toBe(0);

    const dry = await as('admin').post('/v1/admin/users/import', {
      kind: 'STUDENT',
      rows: [row(1), row(2)],
    });
    expect(dry.body).toMatchObject({ dryRun: true, valid: 2, created: 0, errors: [] });
    const go = await as('admin').post('/v1/admin/users/import', {
      kind: 'STUDENT',
      dryRun: false,
      rows: [row(1), row(2)],
    });
    expect(go.body.created).toBe(2);
    expect(
      await prisma.studentProfile.count({
        where: { registrationNo: { startsWith: `IMP${tag}` }, batchId: ids.ceA },
      }),
    ).toBe(2);
  });

  it('exports CSV with formulas neutralised', async () => {
    await prisma.user.update({ where: { id: newStudent }, data: { fullName: '=HYPERLINK("x")' } });
    const res = await as('admin').get('/v1/admin/users/export?kind=STUDENT');
    expect(res.status).toBe(200);
    expect(res.body.csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(res.body.filename).toMatch(/^ailab-student-/);
  });
});

describe('courses and teaching', () => {
  let courseId = '';

  it('HODs cannot create, publish, archive or staff courses', async () => {
    const body = {
      code: 'ce100',
      title: 'Not mine to make',
      departmentId: ids.ce,
      semesterId: ids.sem,
      teacherId: ids.teacher,
    };
    expect((await as('coord').post('/v1/admin/courses', body)).status).toBe(403);
  });

  it('the Main Admin creates and staffs a course; the HOD enrols a class', async () => {
    const res = await as('admin').post('/v1/admin/courses', {
      code: 'ce101',
      title: 'Programming in C',
      departmentId: ids.ce,
      semesterId: ids.sem,
      teacherId: ids.teacher,
    });
    expect(res.status).toBe(201);
    courseId = res.body.id;
    const hodView = await as('coord').get(`/v1/admin/courses/${courseId}`);
    expect(hodView.body).toMatchObject({ canManage: false, canEnrol: true });
    expect((await as('admin').get(`/v1/admin/courses/${courseId}`)).body).toMatchObject({
      canManage: true,
      canEnrol: true,
    });
    const enrol = await as('coord').post(`/v1/admin/courses/${courseId}/enrolments`, {
      batchId: ids.ceA,
    });
    expect(enrol.status).toBe(200);
    expect(enrol.body.added).toBeGreaterThanOrEqual(3);
    // Course status and staff are the Main Admin's.
    expect(
      (await as('coord').put(`/v1/admin/courses/${courseId}/status`, { status: 'PUBLISHED' }))
        .status,
    ).toBe(403);
    expect(
      (
        await as('coord').post(`/v1/admin/courses/${courseId}/staff`, {
          userId: ids.coord,
          role: 'ASSISTANT',
        })
      ).status,
    ).toBe(403);
    expect(
      (await as('coord').del(`/v1/admin/courses/${courseId}/staff/${ids.teacher}`)).status,
    ).toBe(403);
    expect(
      (await as('admin').put(`/v1/admin/courses/${courseId}/status`, { status: 'PUBLISHED' }))
        .status,
    ).toBe(204);
    const removeLast = await as('admin').del(`/v1/admin/courses/${courseId}/staff/${ids.teacher}`);
    expect(removeLast.status).toBe(409);
    const load = await as('coord').get('/v1/admin/workload');
    const t = load.body.find((r: { teacher: { id: string } }) => r.teacher.id === ids.teacher);
    expect(t.courses).toBe(1);
    expect(t.students).toBeGreaterThanOrEqual(3);
  });

  it('admin roles alone give no teaching: Main Admin and a pure HOD are refused', async () => {
    const hodOnly = await fx.makeUser({ departmentAdminOf: ids.ce });
    const hodToken = (await login(hodOnly.username)).body.accessToken as string;
    for (const token of [tokens.admin!, hodToken]) {
      const get = (path: string) => http().get(path).set('authorization', `Bearer ${token}`);
      expect((await get('/v1/teacher/classes')).status).toBe(403);
      expect((await get(`/v1/teacher/classes/${courseId}/students`)).status).toBe(403);
      expect(
        (
          await http().post('/v1/teacher/classes').set('authorization', `Bearer ${token}`).send({
            code: 'CE199',
            title: 'Not theirs to teach',
            kind: 'THEORY',
            departmentId: ids.ce,
            semesterId: ids.sem,
          })
        ).status,
      ).toBe(403);
    }
  });

  it('HODs cannot reassign teaching', async () => {
    const res = await as('coord').post(`/v1/admin/courses/${courseId}/reassign`, {
      fromUserId: ids.teacher,
      toUserId: ids.coord,
    });
    expect(res.status).toBe(403);
  });

  it('reassigns teaching to another teacher', async () => {
    const res = await as('admin').post(`/v1/admin/courses/${courseId}/reassign`, {
      fromUserId: ids.teacher,
      toUserId: ids.coord,
    });
    expect(res.status).toBe(204);
    const d = await as('admin').get(`/v1/admin/courses/${courseId}`);
    expect(d.body.teachers.map((t: { id: string }) => t.id)).toEqual([ids.coord]);
  });

  it('archives a closed semester: courses archived, enrolments completed', async () => {
    const open = await as('admin').post(`/v1/admin/semesters/${ids.sem}/archive`);
    expect(open.status).toBe(409);
    const sem = await prisma.semester.findUniqueOrThrow({ where: { id: ids.sem } });
    const closed = await as('admin').put(`/v1/admin/semesters/${ids.sem}`, {
      academicYearId: ids.year,
      number: 1,
      label: sem.label,
      startsOn: iso(sem.startsOn),
      endsOn: iso(sem.endsOn),
      status: 'CLOSED',
    });
    expect(closed.status).toBe(200);
    const res = await as('admin').post(`/v1/admin/semesters/${ids.sem}/archive`);
    expect(res.status).toBe(200);
    expect(res.body.courses).toBe(1);
    expect(await prisma.courseEnrolment.count({ where: { courseId, status: 'ACTIVE' } })).toBe(0);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: courseId } })).status).toBe(
      'ARCHIVED',
    );
  });

  it('promotes a class and graduates it after the last semester', async () => {
    const p1 = await as('coord').post(`/v1/admin/batches/${ids.ceB}/promote`, {});
    expect(p1.body.currentSemester).toBe(2);
    const p2 = await as('coord').post(`/v1/admin/batches/${ids.ceB}/promote`, {});
    expect(p2.status).toBe(409);
    const g = await as('coord').post(`/v1/admin/batches/${ids.ceB}/promote`, { graduate: true });
    expect(g.status).toBe(200);
    expect(g.body.graduated).toBe(1);
    const st = await prisma.studentProfile.findFirstOrThrow({
      where: { batchId: ids.ceB },
      include: { user: true },
    });
    expect(st.user.status).toBe('ARCHIVED');
  });
});

describe('institution settings', () => {
  it('only institution admins change settings, and every change is audited', async () => {
    const policy = {
      student: { aiTutor: false, directMessages: true, questionPapers: true, codeExecution: true },
      teacher: { createCourses: true, runIntegrity: true, createExams: true },
    };
    expect((await as('coord').put('/v1/admin/institution/settings/access', policy)).status).toBe(
      403,
    );
    const res = await as('admin').put('/v1/admin/institution/settings/access', policy);
    expect(res.status).toBe(200);
    expect(res.body.settings.access.student.aiTutor).toBe(false);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'institution.settings.access', institutionId: fx.institution.id },
      }),
    ).toBe(1);
  });

  it('enforces what students may use', async () => {
    const tutor = await as('student').get('/v1/student/tutor/status');
    expect(tutor.status).toBe(403);
    const me = await as('student').get('/v1/me');
    expect(me.body.access.student.aiTutor).toBe(false);
  });

  it('enforces the password policy', async () => {
    await as('admin').put('/v1/admin/institution/settings/security', {
      passwordMinLength: 12,
      passwordRequireNumber: true,
      passwordRequireMixedCase: false,
      sessionDays: 7,
    });
    const weak = await http()
      .post('/v1/auth/password/change')
      .set('authorization', `Bearer ${tokens.teacher}`)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'no-digits-here-at-all' });
    expect(weak.status).toBe(422);
    expect(weak.body.errors[0].message).toMatch(/number/);
  });

  it('rejects an invalid section and bad values', async () => {
    expect((await as('admin').put('/v1/admin/institution/settings/nope', {})).status).toBe(404);
    const bad = await as('admin').put('/v1/admin/institution/settings/academic', {
      attendanceThreshold: 75,
      latePenaltyPerDayPct: 30,
      maxLatePenaltyPct: 10,
      defaultMaxAttempts: 1,
    });
    expect(bad.status).toBe(422);
    expect(bad.body.errors[0].path).toBe('maxLatePenaltyPct');
  });

  it('starts new work from the academic policies and defaults', async () => {
    expect(
      (
        await as('admin').put('/v1/admin/institution/settings/academic', {
          attendanceThreshold: 60,
          latePenaltyPerDayPct: 5,
          maxLatePenaltyPct: 20,
          defaultMaxAttempts: 3,
        })
      ).status,
    ).toBe(200);
    await as('admin').put('/v1/admin/institution/settings/defaults', {
      courseTint: 'clay',
      assessment: 'PRACTICAL',
      experimentLanguage: 'java',
    });
    const me = await as('teacher').get('/v1/me');
    expect(me.body.policy).toMatchObject({
      attendanceThreshold: 60,
      defaultMaxAttempts: 3,
      experimentLanguage: 'java',
    });

    // The fixture semester was archived above; work goes into a fresh one.
    const year = await prisma.academicYear.create({
      data: {
        institutionId: fx.institution.id,
        label: `P-${randomUUID().slice(0, 4)}`,
        startsOn: day(-10),
        endsOn: day(300),
        status: 'ACTIVE',
      },
    });
    const sem = await prisma.semester.create({
      data: {
        academicYearId: year.id,
        number: 1,
        label: 'Odd',
        startsOn: day(-5),
        endsOn: day(120),
        status: 'ACTIVE',
      },
    });
    const course = await as('admin').post('/v1/admin/courses', {
      code: 'ce250',
      title: 'Policies',
      departmentId: ids.ce,
      semesterId: sem.id,
      teacherId: ids.teacher,
    });
    expect(course.status).toBe(201);
    const c = await prisma.course.findUniqueOrThrow({ where: { id: course.body.id } });
    expect([c.tint, c.assessment]).toEqual(['clay', 'PRACTICAL']);
    const section = await prisma.courseSection.create({
      data: { courseId: c.id, title: 'Unit 1', position: 1, status: 'PUBLISHED' },
    });
    const a = await as('teacher').post('/v1/teacher/assignments', {
      courseId: c.id,
      sectionId: section.id,
      title: 'Policy check',
      dueAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      maxMarks: 10,
      questions: { kind: 'TEXT', text: 'Explain.' },
    });
    expect(a.status).toBe(201);
    const stored = await prisma.assignment.findFirstOrThrow({
      where: { activity: { courseId: c.id } },
    });
    expect(stored.maxAttempts).toBe(3);
    expect(stored.latePolicy).toEqual({ penaltyPerDayPct: 5, maxPenaltyPct: 20 });
  });

  it('maintenance keeps everyone but administrators out', async () => {
    await as('admin').put('/v1/admin/institution/settings/maintenance', {
      enabled: true,
      message: 'Back at 6 pm.',
    });
    const blocked = await as('teacher').get('/v1/teacher/integrity');
    expect(blocked.status).toBe(503);
    expect(blocked.body.detail).toBe('Back at 6 pm.');
    expect((await as('teacher').get('/v1/me')).status).toBe(200);
    expect((await login(usernames.teacher!)).status).toBe(503);
    expect((await as('admin').get('/v1/admin/overview')).body.maintenance).toBe(true);
    await as('admin').put('/v1/admin/institution/settings/maintenance', {
      enabled: false,
      message: '',
    });
    expect((await as('teacher').get('/v1/teacher/integrity')).status).toBe(200);
  });
});

describe('audit and operations', () => {
  it('lists audit events with filters and shows coordinators only their people', async () => {
    const all = await as('admin').get('/v1/admin/audit?category=user&limit=10');
    expect(all.status).toBe(200);
    expect(all.body.items.length).toBeGreaterThan(0);
    expect(
      all.body.items.every(
        (i: { action: string }) => i.action.startsWith('user.') || i.action.startsWith('student.'),
      ),
    ).toBe(true);
    const mine = await as('coord').get('/v1/admin/audit?limit=200');
    expect(
      mine.body.items.some((i: { actor: { id: string } | null }) => i.actor?.id === ids.admin),
    ).toBe(false);
  });

  it('signs everyone else out', async () => {
    const res = await as('admin').post('/v1/admin/system/sign-out-everyone');
    expect(res.status).toBe(200);
    expect(res.body.revoked).toBeGreaterThan(0);
    expect((await as('admin').get('/v1/admin/overview')).status).toBe(200);
    expect((await as('teacher').get('/v1/me')).status).toBe(401);
  });

  it('never deletes audit events during retention', async () => {
    const before = await prisma.auditEvent.count();
    const res = await as('admin').post('/v1/admin/system/retention/run');
    expect(res.status).toBe(200);
    expect(await prisma.auditEvent.count()).toBe(before + 1);
  });
});
