import type { ConversationSummary, Inbox } from '@ailab/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

/**
 * Messages: private chats decided by shared courses, one channel per course, teacher-made
 * groups (invite-only or open), moderation, attachments and read state. Same API for both roles.
 */

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
type Who = 'teacher' | 'other' | 'amal' | 'bina' | 'outsider';
const tokens = {} as Record<Who, string>;
const ids = {} as Record<Who | 'course' | 'channel' | 'dm' | 'group', string>;

const PNG = Buffer.concat([
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
  Buffer.alloc(64, 1),
]);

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
  const users = {
    teacher: await fx.makeUser({ role: 'TEACHER' }),
    other: await fx.makeUser({ role: 'TEACHER' }),
    amal: await fx.makeUser({ role: 'STUDENT' }),
    bina: await fx.makeUser({ role: 'STUDENT' }),
    outsider: await fx.makeUser({ role: 'STUDENT' }),
  };
  for (const k of ['amal', 'bina', 'outsider'] as const)
    await prisma.studentProfile.create({
      data: {
        userId: users[k].id,
        institutionId: fx.institution.id,
        registrationNo: `R-${randomUUID().slice(0, 6)}`,
      },
    });
  const course = await prisma.course.create({
    data: {
      institutionId: fx.institution.id,
      departmentId: fx.department.id,
      semesterId: sem.id,
      code: 'MSG1',
      title: 'Messaging 101',
      status: 'PUBLISHED',
      staff: { create: { userId: users.teacher.id } },
      enrolments: { create: [{ userId: users.amal.id }, { userId: users.bina.id }] },
    },
  });
  ids.course = course.id;
  for (const [k, u] of Object.entries(users)) {
    ids[k as Who] = u.id;
    const res = await http()
      .post('/v1/auth/login')
      .send({ identifier: u.username, password: TEST_PASSWORD });
    tokens[k as Who] = res.body.accessToken;
  }
});
afterAll(async () => {
  await app?.close();
});

const as = (who: Who) => ({
  get: (path: string) => http().get(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`),
  post: (path: string, body: object = {}) =>
    http().post(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`).send(body),
  put: (path: string, body: object) =>
    http().put(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`).send(body),
  patch: (path: string, body: object) =>
    http().patch(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`).send(body),
  del: (path: string) => http().delete(`/v1${path}`).set('authorization', `Bearer ${tokens[who]}`),
});

const inbox = async (who: Who) => (await as(who).get('/messages')).body as Inbox;
const find = (i: Inbox, id: string) =>
  i.conversations.find((c) => c.id === id) as ConversationSummary;

describe('class channels', () => {
  it('gives every published course one channel for its teachers and students', async () => {
    const t = await inbox('teacher');
    const channel = t.conversations.find((c) => c.kind === 'CLASS');
    expect(channel?.course?.code).toBe('MSG1');
    expect(channel?.memberCount).toBe(3);
    ids.channel = channel!.id;
    const a = await inbox('amal');
    expect(a.conversations.map((c) => c.id)).toContain(ids.channel);
    expect((await inbox('outsider')).conversations).toHaveLength(0);
    expect((await as('outsider').get(`/messages/conversations/${ids.channel}`)).status).toBe(404);
  });

  it('counts unread messages until they are read', async () => {
    const sent = await as('teacher').post(`/messages/conversations/${ids.channel}/messages`, {
      body: 'Module 1 notes are up.',
    });
    expect(sent.status).toBe(201);
    expect(sent.body.sender.role).toBe('TEACHER');
    const a = await inbox('amal');
    expect(find(a, ids.channel).unread).toBe(1);
    expect(a.unread).toBe(1);
    expect(find(a, ids.channel).lastMessage?.preview).toBe('Module 1 notes are up.');
    expect(find(await inbox('teacher'), ids.channel).unread).toBe(0);
    await as('amal').post(`/messages/conversations/${ids.channel}/read`);
    expect((await inbox('amal')).unread).toBe(0);
  });

  it('lets teachers make a channel teachers-only and remove messages', async () => {
    const q = await as('amal').post(`/messages/conversations/${ids.channel}/messages`, {
      body: 'Is the lab on Friday?',
    });
    expect(q.status).toBe(201);
    expect(
      (await as('amal').patch(`/messages/conversations/${ids.channel}`, { posting: 'STAFF' }))
        .status,
    ).toBe(403);
    expect(
      (await as('teacher').patch(`/messages/conversations/${ids.channel}`, { posting: 'STAFF' }))
        .status,
    ).toBe(200);
    expect(
      (await as('bina').post(`/messages/conversations/${ids.channel}/messages`, { body: 'hi' }))
        .status,
    ).toBe(403);
    // A student can't remove someone else's message; the course's teacher can.
    expect((await as('bina').del(`/messages/${q.body.id}`)).status).toBe(403);
    expect((await as('teacher').del(`/messages/${q.body.id}`)).status).toBe(200);
    const page = await as('bina').get(`/messages/conversations/${ids.channel}/messages`);
    const removed = page.body.messages.find((m: { id: string }) => m.id === q.body.id);
    expect(removed).toMatchObject({ deleted: true, body: '' });
    // The change is a system line everyone sees.
    expect(
      page.body.messages.some(
        (m: { system: boolean; body: string }) => m.system && /teachers-only/.test(m.body),
      ),
    ).toBe(true);
    await as('teacher').patch(`/messages/conversations/${ids.channel}`, { posting: 'EVERYONE' });
  });
});

describe('private chats', () => {
  it('connects teachers with their students, teachers with teachers, and classmates', async () => {
    const dir = (await as('amal').get('/messages/directory')).body;
    const names = dir.people.map((p: { id: string }) => p.id);
    expect(names).toEqual(expect.arrayContaining([ids.teacher, ids.bina]));
    expect(names).not.toContain(ids.outsider);
    expect(names).not.toContain(ids.other);
    expect(dir.canCreateGroups).toBe(false);

    expect((await as('amal').post('/messages/direct', { userId: ids.outsider })).status).toBe(403);
    expect((await as('other').post('/messages/direct', { userId: ids.teacher })).status).toBe(200);
    expect((await as('other').post('/messages/direct', { userId: ids.amal })).status).toBe(403);

    const dm = await as('amal').post('/messages/direct', { userId: ids.bina });
    expect(dm.status).toBe(200);
    ids.dm = dm.body.id;
    // Opening it again finds the same chat, from either side.
    expect((await as('bina').post('/messages/direct', { userId: ids.amal })).body.id).toBe(ids.dm);
    const sent = await as('amal').post(`/messages/conversations/${ids.dm}/messages`, {
      body: 'Want to revise together?',
      clientId: 'client-abc-123',
    });
    // A retried send with the same client id doesn't post twice.
    const again = await as('amal').post(`/messages/conversations/${ids.dm}/messages`, {
      body: 'Want to revise together?',
      clientId: 'client-abc-123',
    });
    expect(again.body.id).toBe(sent.body.id);
    const b = find(await inbox('bina'), ids.dm);
    expect(b).toMatchObject({
      kind: 'DIRECT',
      title: expect.stringContaining('User'),
      unread: 1,
      canPost: true,
    });
    expect(b.other?.id).toBe(ids.amal);
    expect((await as('teacher').get(`/messages/conversations/${ids.dm}`)).status).toBe(404);
  });

  it('lets a course’s teachers turn classmates’ private chats off', async () => {
    expect(
      (
        await as('amal').put(`/messages/courses/${ids.course}/student-direct-messages`, {
          allowed: false,
        })
      ).status,
    ).toBe(404);
    await as('teacher').put(`/messages/courses/${ids.course}/student-direct-messages`, {
      allowed: false,
    });
    expect(find(await inbox('bina'), ids.dm).canPost).toBe(false);
    expect(
      (await as('bina').post(`/messages/conversations/${ids.dm}/messages`, { body: 'yes!' }))
        .status,
    ).toBe(403);
    // History stays readable; students can still reach their teacher.
    expect(
      (await as('bina').get(`/messages/conversations/${ids.dm}/messages`)).body.messages,
    ).toHaveLength(1);
    expect((await as('bina').post('/messages/direct', { userId: ids.teacher })).status).toBe(200);
    await as('teacher').put(`/messages/courses/${ids.course}/student-direct-messages`, {
      allowed: true,
    });
    expect(
      (await as('bina').post(`/messages/conversations/${ids.dm}/messages`, { body: 'yes!' }))
        .status,
    ).toBe(201);
  });

  it('replies, reacts and edits within the rules', async () => {
    const page = await as('bina').get(`/messages/conversations/${ids.dm}/messages`);
    const first = page.body.messages[0];
    const reply = await as('bina').post(`/messages/conversations/${ids.dm}/messages`, {
      body: 'Tomorrow at 4?',
      replyToId: first.id,
    });
    expect(reply.body.replyTo).toMatchObject({ id: first.id, preview: 'Want to revise together?' });
    await as('amal').post(`/messages/${reply.body.id}/reactions`, { emoji: '👍' });
    let msgs = (await as('bina').get(`/messages/conversations/${ids.dm}/messages`)).body.messages;
    expect(msgs.at(-1).reactions).toEqual([
      expect.objectContaining({ emoji: '👍', count: 1, mine: false }),
    ]);
    // Reacting again takes it back.
    await as('amal').post(`/messages/${reply.body.id}/reactions`, { emoji: '👍' });
    msgs = (await as('bina').get(`/messages/conversations/${ids.dm}/messages`)).body.messages;
    expect(msgs.at(-1).reactions).toEqual([]);
    expect(
      (await as('amal').post(`/messages/${reply.body.id}/reactions`, { emoji: '🍕' })).status,
    ).toBe(422);

    expect((await as('amal').patch(`/messages/${reply.body.id}`, { body: 'hacked' })).status).toBe(
      403,
    );
    expect(
      (await as('bina').patch(`/messages/${reply.body.id}`, { body: 'Tomorrow at 5?' })).status,
    ).toBe(200);
    msgs = (await as('amal').get(`/messages/conversations/${ids.dm}/messages`)).body.messages;
    expect(msgs.at(-1)).toMatchObject({ body: 'Tomorrow at 5?', editedAt: expect.any(String) });
  });
});

describe('groups', () => {
  it('lets only teachers create them, from people they may reach', async () => {
    expect((await as('amal').post('/messages/groups', { title: 'Study' })).status).toBe(403);
    expect(
      (
        await as('teacher').post('/messages/groups', {
          title: 'Lab A',
          courseId: ids.course,
          memberIds: [ids.outsider],
        })
      ).status,
    ).toBe(422);
    const g = await as('teacher').post('/messages/groups', {
      title: 'Project team',
      courseId: ids.course,
      open: true,
      memberIds: [ids.amal],
    });
    expect(g.status).toBe(201);
    ids.group = g.body.id;
    const a = find(await inbox('amal'), ids.group);
    expect(a).toMatchObject({
      kind: 'GROUP',
      title: 'Project team',
      memberCount: 2,
      myRole: 'MEMBER',
    });
  });

  it('lets classmates find and join an open group; outsiders can’t', async () => {
    const dir = (await as('bina').get('/messages/directory')).body;
    expect(dir.groups.map((g: { id: string }) => g.id)).toContain(ids.group);
    expect((await as('outsider').post(`/messages/conversations/${ids.group}/join`)).status).toBe(
      404,
    );
    expect((await as('bina').post(`/messages/conversations/${ids.group}/join`)).status).toBe(200);
    const d = (await as('bina').get(`/messages/conversations/${ids.group}`)).body;
    expect(d.members).toHaveLength(3);
    expect(d.can).toMatchObject({ post: true, manage: false, leave: true });
  });

  it('manages members: remove, promote, leave and hand on ownership', async () => {
    expect(
      (await as('amal').del(`/messages/conversations/${ids.group}/members/${ids.bina}`)).status,
    ).toBe(403);
    expect(
      (await as('teacher').del(`/messages/conversations/${ids.group}/members/${ids.bina}`)).status,
    ).toBe(200);
    expect((await as('bina').get(`/messages/conversations/${ids.group}/messages`)).status).toBe(
      404,
    );
    expect(
      (
        await as('teacher').put(`/messages/conversations/${ids.group}/members/${ids.amal}/role`, {
          role: 'ADMIN',
        })
      ).status,
    ).toBe(200);
    expect((await as('teacher').post(`/messages/conversations/${ids.group}/leave`)).status).toBe(
      200,
    );
    expect(find(await inbox('amal'), ids.group).myRole).toBe('OWNER');
  });

  it('stops posts in an archived group', async () => {
    await as('amal').patch(`/messages/conversations/${ids.group}`, { archived: true });
    const res = await as('amal').post(`/messages/conversations/${ids.group}/messages`, {
      body: 'hello?',
    });
    expect(res.status).toBe(403);
  });
});

describe('attachments', () => {
  it('checks the file and shares it only with the conversation', async () => {
    const fake = await http()
      .post('/v1/messages/files')
      .set('authorization', `Bearer ${tokens.amal}`)
      .set('content-type', 'image/png')
      .send(Buffer.from('not really a png at all'));
    expect(fake.status).toBe(422);

    const up = await http()
      .post('/v1/messages/files')
      .set('authorization', `Bearer ${tokens.amal}`)
      .set('content-type', 'image/png')
      .set('x-file-name', encodeURIComponent('circuit.png'))
      .send(PNG);
    expect(up.status).toBe(201);
    expect(up.body).toMatchObject({ kind: 'image', filename: 'circuit.png' });

    // Someone else can't send my upload.
    expect(
      (
        await as('bina').post(`/messages/conversations/${ids.dm}/messages`, {
          attachmentIds: [up.body.id],
        })
      ).status,
    ).toBe(422);
    const sent = await as('amal').post(`/messages/conversations/${ids.dm}/messages`, {
      attachmentIds: [up.body.id],
    });
    expect(sent.status).toBe(201);
    expect(find(await inbox('bina'), ids.dm).lastMessage?.preview).toBe('Photo');

    const got = await http()
      .get(`/v1/messages/files/${up.body.id}`)
      .set('authorization', `Bearer ${tokens.bina}`);
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toContain('image/png');
    const denied = await http()
      .get(`/v1/messages/files/${up.body.id}`)
      .set('authorization', `Bearer ${tokens.teacher}`);
    expect(denied.status).toBe(404);
    const d = (await as('bina').get(`/messages/conversations/${ids.dm}`)).body;
    expect(d.files[0]).toMatchObject({ id: up.body.id, kind: 'image' });
  });
});
