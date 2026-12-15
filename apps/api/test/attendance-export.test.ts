import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startOfDay } from '../src/teaching/attendance-export.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * Attendance export: saved registers only, for one session or a date range, as a readable
 * workbook, to the same people who can open the register.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
const tokens: Record<'teacher' | 'assistant' | 'other' | 'student', string> = {} as never;
let courseId: string;
let otherCourseId: string;
const sessions: Record<'taken1' | 'taken2' | 'open' | 'elsewhere', string> = {} as never;

/** Reads a zip's entries (stored or deflated) into text. */
function unzip(buf: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString('utf8');
    const data = buf.subarray(i + 30 + nameLen + extra, i + 30 + nameLen + extra + size);
    out[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    i += 30 + nameLen + extra + size;
  }
  return out;
}

const binary = (
  res: { on: (e: string, cb: (c?: Buffer) => void) => void },
  cb: (e: null, b: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on('data', (c) => chunks.push(c!));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

// 10:00 India time on 1, 2 and 3 Dec 2026.
const at = (day: string) => new Date(`${day}T04:30:00Z`);

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  const fx = await makeInstitution(prisma);
  const year = await prisma.academicYear.create({
    data: {
      institutionId: fx.institution.id,
      label: `2026-${randomUUID().slice(0, 4)}`,
      startsOn: new Date('2026-06-01'),
      endsOn: new Date('2027-05-31'),
    },
  });
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      number: 5,
      label: 'Semester 5',
      startsOn: new Date('2026-11-01'),
      endsOn: new Date('2027-03-31'),
    },
  });
  const teacher = await fx.makeUser({ role: 'TEACHER' });
  const assistant = await fx.makeUser({ role: 'TEACHER' });
  const other = await fx.makeUser({ role: 'TEACHER' });
  const student = await fx.makeUser({ role: 'STUDENT' });
  const amal = await fx.makeUser({ role: 'STUDENT' });
  await prisma.studentProfile.create({
    data: { userId: amal.id, institutionId: fx.institution.id, registrationNo: 'R-001' },
  });
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'AT1',
      title: 'Attendance & <Records>',
      status: 'PUBLISHED',
      staff: { create: [{ userId: teacher.id }, { userId: assistant.id, role: 'ASSISTANT' }] },
      enrolments: { create: [{ userId: student.id }, { userId: amal.id }] },
    },
  });
  courseId = course.id;
  const otherCourse = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'AT2',
      title: 'Other',
      status: 'PUBLISHED',
      staff: { create: { userId: other.id } },
    },
  });
  otherCourseId = otherCourse.id;
  const mk = async (cid: string, day: string, kind: 'LECTURE' | 'LAB', taken: boolean) =>
    (
      await prisma.classSession.create({
        data: {
          courseId: cid,
          kind,
          title: kind === 'LAB' ? 'Lab 1' : '',
          startsAt: at(day),
          endsAt: new Date(at(day).getTime() + 3600e3),
          ...(taken
            ? {
                takenAt: at(day),
                takenById: teacher.id,
                marks: {
                  create: [
                    { studentId: amal.id, status: day === '2026-12-01' ? 'PRESENT' : 'LATE' },
                    { studentId: student.id, status: 'ABSENT' },
                  ],
                },
              }
            : {}),
        },
      })
    ).id;
  sessions.taken1 = await mk(courseId, '2026-12-01', 'LECTURE', true);
  sessions.taken2 = await mk(courseId, '2026-12-02', 'LAB', true);
  sessions.open = await mk(courseId, '2026-12-03', 'LECTURE', false);
  sessions.elsewhere = await mk(otherCourseId, '2026-12-01', 'LECTURE', false);
  for (const [k, u] of Object.entries({ teacher, assistant, other, student })) {
    const res = await http()
      .post('/v1/auth/login')
      .send({ identifier: u.username, password: TEST_PASSWORD });
    tokens[k as keyof typeof tokens] = res.body.accessToken;
  }
});
afterAll(async () => {
  await app?.close();
});

const get = (who: keyof typeof tokens, path: string) =>
  http().get(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`);

describe('startOfDay', () => {
  it('is local midnight in the institution zone', () => {
    expect(startOfDay('2026-12-01', 'Asia/Kolkata').toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(startOfDay('2026-07-01', 'Europe/London').toISOString()).toBe(
      '2026-06-30T23:00:00.000Z',
    );
  });
});

describe('attendance export', () => {
  it('summarises saved and unsaved sessions in a range', async () => {
    const res = await get(
      'teacher',
      `/teacher/classes/${courseId}/attendance/export/summary?from=2026-12-01&to=2026-12-03`,
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      saved: 2,
      unsaved: 1,
      students: 2,
      filename: 'attendance-AT1-2026-12-01-to-2026-12-03.xlsx',
    });
  });

  it('exports a readable workbook of saved registers only', async () => {
    const res = await get(
      'assistant',
      `/teacher/classes/${courseId}/attendance/export?from=2026-12-01&to=2026-12-03`,
    )
      .buffer(true)
      .parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain(
      'attendance-AT1-2026-12-01-to-2026-12-03.xlsx',
    );
    const files = unzip(res.body as Buffer);
    expect(Object.keys(files)).toContain('xl/worksheets/sheet1.xml');
    const register = files['xl/worksheets/sheet1.xml']!;
    // Escaped course title, student identifier and name, statuses, and the left-out note.
    expect(register).toContain('Attendance &amp; &lt;Records&gt;');
    expect(register).toContain('R-001');
    expect(register).toContain('Present');
    expect(register).toContain('Late');
    expect(register).toContain('Absent');
    expect(register).toContain('1 session in this range was not taken');
    expect(register).toContain('Lecture');
    expect(register).toContain('Lab');
    expect(register).toContain('<pane');
    expect(register).toContain('<cols>');
    // Two saved sessions as columns, not the unsaved third one.
    expect(register).toContain('01 Dec 2026');
    expect(register).toContain('02 Dec 2026');
    expect(register).not.toContain('03 Dec 2026\n');
    // amal: 1 present + 1 late = 100%.
    expect(register).toMatch(/<v>100<\/v>/);
    const sessionsSheet = files['xl/worksheets/sheet2.xml']!;
    expect(sessionsSheet).toContain('Lab 1');
    expect(files['xl/workbook.xml']).toContain('name="Register"');
    expect(files['xl/workbook.xml']).toContain('name="Sessions"');
    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'attendance.exported', entityId: courseId },
    });
    expect(audit).not.toBeNull();
  });

  it('exports one session with a dated filename', async () => {
    const res = await get(
      'teacher',
      `/teacher/classes/${courseId}/attendance/export?sessionId=${sessions.taken2}`,
    )
      .buffer(true)
      .parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('attendance-AT1-2026-12-02-lab.xlsx');
  });

  it('refuses a session whose register was never saved, and empty ranges, with a reason', async () => {
    const one = await get(
      'teacher',
      `/teacher/classes/${courseId}/attendance/export?sessionId=${sessions.open}`,
    );
    expect(one.status).toBe(409);
    expect(one.body.detail).toContain("hasn't been saved");
    const range = await get(
      'teacher',
      `/teacher/classes/${courseId}/attendance/export?from=2026-12-03&to=2026-12-03`,
    );
    expect(range.status).toBe(409);
    expect(range.body.detail).toContain('No saved attendance');
    const none = await get(
      'teacher',
      `/teacher/classes/${courseId}/attendance/export?from=2027-01-01&to=2027-01-02`,
    );
    expect(none.status).toBe(409);
    expect(none.body.detail).toBe('No sessions in this range.');
  });

  it('validates the query (422)', async () => {
    const bad = await get(
      'teacher',
      `/teacher/classes/${courseId}/attendance/export?from=2026-12-05&to=2026-12-01`,
    );
    expect(bad.status).toBe(422);
    expect(bad.body.errors[0].path).toBe('to');
    const both = await get(
      'teacher',
      `/teacher/classes/${courseId}/attendance/export?sessionId=${sessions.taken1}&from=2026-12-01&to=2026-12-02`,
    );
    expect(both.status).toBe(422);
    const missing = await get('teacher', `/teacher/classes/${courseId}/attendance/export`);
    expect(missing.status).toBe(422);
  });

  it('is limited to staff on the course', async () => {
    expect(
      (
        await get(
          'other',
          `/teacher/classes/${courseId}/attendance/export?from=2026-12-01&to=2026-12-02`,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await get(
          'student',
          `/teacher/classes/${courseId}/attendance/export?from=2026-12-01&to=2026-12-02`,
        )
      ).status,
    ).toBe(403);
    // A session of another course can't be pulled through this course.
    expect(
      (
        await get(
          'teacher',
          `/teacher/classes/${courseId}/attendance/export?sessionId=${sessions.elsewhere}`,
        )
      ).status,
    ).toBe(404);
  });
});
