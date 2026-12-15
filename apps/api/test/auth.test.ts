import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
let fx: Awaited<ReturnType<typeof makeInstitution>>;

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  fx = await makeInstitution(prisma);
});
afterAll(async () => {
  await app?.close();
});

function refreshCookie(res: { headers: Record<string, unknown> }) {
  const raw = res.headers['set-cookie'] as string[] | undefined;
  const c = raw?.find((v) => v.startsWith('ailab_rt='));
  return c?.split(';')[0];
}

async function login(identifier: string, password = TEST_PASSWORD) {
  return http().post('/v1/auth/login').send({ identifier, password });
}

describe('POST /v1/auth/login', () => {
  it('signs in by username or email (case-insensitive) and returns roles from the server', async () => {
    const user = await fx.makeUser({ role: 'INSTITUTION_ADMIN' });
    for (const identifier of [user.username, user.username.toUpperCase(), user.email]) {
      const res = await login(identifier);
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTypeOf('string');
      expect(res.body.refreshToken).toBeUndefined(); // web gets a cookie, not a body token
      expect(res.body.me.user.id).toBe(user.id);
      expect(res.body.me.roles).toEqual([
        { role: 'INSTITUTION_ADMIN', scopeType: 'INSTITUTION', scopeId: fx.institution.id },
      ]);
      expect(res.body.me.permissions).toContain('role.assign');
      const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
        c.startsWith('ailab_rt='),
      );
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/v1\/auth/);
    }
  });

  it('ignores any role the client tries to send', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const res = await http()
      .post('/v1/auth/login')
      .send({ identifier: user.username, password: TEST_PASSWORD, role: 'INSTITUTION_ADMIN' });
    expect(res.status).toBe(200);
    expect(res.body.me.roles.map((r: { role: string }) => r.role)).toEqual(['STUDENT']);
    expect(res.body.me.permissions).toEqual([]);
  });

  it('rejects a wrong password with a generic error and records an audit event', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const res = await login(user.username, 'wrong-password-1');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    const audit = await prisma.auditEvent.findFirst({
      where: { entityId: user.id, action: 'auth.login.failed' },
    });
    expect(audit).not.toBeNull();
  });

  it('gives the same error for an unknown user', async () => {
    const res = await login('nobody-here-xyz');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('blocks suspended and invited accounts', async () => {
    for (const status of ['SUSPENDED', 'INVITED'] as const) {
      const user = await fx.makeUser({ role: 'STUDENT', status });
      const res = await login(user.username);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
    }
  });

  it('locks an identifier after repeated failures', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    for (let i = 0; i < 5; i++) await login(user.username, 'bad-password-9');
    const res = await login(user.username); // even the correct password is refused while locked
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMITED');
  });

  it('returns field-level validation errors', async () => {
    const res = await http().post('/v1/auth/login').send({ identifier: '' });
    expect(res.status).toBe(422);
    expect(res.body.errors.map((e: { path: string }) => e.path).sort()).toEqual([
      'identifier',
      'password',
    ]);
  });
});

describe('authenticated requests', () => {
  it('rejects missing and malformed tokens', async () => {
    expect((await http().get('/v1/me')).status).toBe(401);
    const bad = await http().get('/v1/me').set('authorization', 'Bearer not-a-jwt');
    expect(bad.status).toBe(401);
    expect(bad.body.code).toBe('UNAUTHENTICATED');
  });

  it('GET /v1/me returns the current user', async () => {
    const user = await fx.makeUser({ departmentAdminOf: fx.department.id, role: 'TEACHER' });
    const { body } = await login(user.username);
    const me = await http().get('/v1/me').set('authorization', `Bearer ${body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe(user.username);
    // HOD / Coordinator: enrolment and department records, not course creation or roles.
    expect(me.body.permissions).toContain('course.enrolment.manage');
    expect(me.body.permissions).not.toContain('course.create');
    expect(me.body.permissions).not.toContain('role.assign');
    expect(me.body.permissions).not.toContain('institution.manage');
  });

  it('reports the previous sign-in, not the current one', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const first = await login(user.username);
    expect(first.body.me.previousLoginAt).toBeNull();
    const second = await login(user.username);
    expect(second.body.me.previousLoginAt).toBeTypeOf('string');
    const me = await http().get('/v1/me').set('authorization', `Bearer ${second.body.accessToken}`);
    expect(me.body.previousLoginAt).toBe(second.body.me.previousLoginAt);
  });

  it('suspending a user cuts off their existing access token immediately', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const { body } = await login(user.username);
    await prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
    const me = await http().get('/v1/me').set('authorization', `Bearer ${body.accessToken}`);
    expect(me.status).toBe(403);
  });
});

describe('refresh token rotation', () => {
  it('rotates the refresh token and issues a working access token', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const first = await login(user.username);
    const cookie1 = refreshCookie(first)!;
    const r = await http().post('/v1/auth/refresh').set('cookie', cookie1).send({});
    expect(r.status).toBe(200);
    const cookie2 = refreshCookie(r)!;
    expect(cookie2).not.toBe(cookie1);
    const me = await http().get('/v1/me').set('authorization', `Bearer ${r.body.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('detects reuse of an old refresh token and revokes the whole session family', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const first = await login(user.username);
    const old = refreshCookie(first)!;
    const r1 = await http().post('/v1/auth/refresh').set('cookie', old).send({});
    const current = refreshCookie(r1)!;

    // Move the rotation outside the race-grace window, then replay the old token.
    await prisma.userSession.updateMany({
      where: { userId: user.id, rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });
    const replay = await http().post('/v1/auth/refresh').set('cookie', old).send({});
    expect(replay.status).toBe(401);

    // The legitimate newest token is now dead too.
    const after = await http().post('/v1/auth/refresh').set('cookie', current).send({});
    expect(after.status).toBe(401);
    const me = await http().get('/v1/me').set('authorization', `Bearer ${r1.body.accessToken}`);
    expect(me.status).toBe(401);
  });

  it('mobile clients receive and send the refresh token in the body', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const res = await http()
      .post('/v1/auth/login')
      .set('x-client', 'mobile')
      .send({ identifier: user.username, password: TEST_PASSWORD });
    expect(res.body.refreshToken).toBeTypeOf('string');
    expect(refreshCookie(res)).toBeUndefined();
    const r = await http()
      .post('/v1/auth/refresh')
      .set('x-client', 'mobile')
      .send({ refreshToken: res.body.refreshToken });
    expect(r.status).toBe(200);
    expect(r.body.refreshToken).toBeTypeOf('string');
  });
});

describe('logout, sessions and password change', () => {
  it('logout revokes the session and its access token', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const res = await login(user.username);
    const auth = { authorization: `Bearer ${res.body.accessToken}` };
    expect((await http().post('/v1/auth/logout').set(auth)).status).toBe(204);
    expect((await http().get('/v1/me').set(auth)).status).toBe(401);
    const r = await http().post('/v1/auth/refresh').set('cookie', refreshCookie(res)!).send({});
    expect(r.status).toBe(401);
  });

  it('lists active sessions and lets the user revoke another device', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const laptop = await login(user.username);
    const phone = await login(user.username);
    const auth = { authorization: `Bearer ${laptop.body.accessToken}` };
    const list = await http().get('/v1/auth/sessions').set(auth);
    expect(list.body).toHaveLength(2);
    const other = list.body.find((s: { current: boolean }) => !s.current);
    expect((await http().delete(`/v1/auth/sessions/${other.id}`).set(auth)).status).toBe(204);
    const phoneMe = await http()
      .get('/v1/me')
      .set('authorization', `Bearer ${phone.body.accessToken}`);
    expect(phoneMe.status).toBe(401);
  });

  it('changing the password signs out other devices and validates the new password', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const a = await login(user.username);
    const b = await login(user.username);
    const auth = { authorization: `Bearer ${a.body.accessToken}` };

    const weak = await http()
      .post('/v1/auth/password/change')
      .set(auth)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'short' });
    expect(weak.status).toBe(422);

    const wrong = await http()
      .post('/v1/auth/password/change')
      .set(auth)
      .send({ currentPassword: 'not-it-123', newPassword: 'Brand-new-pass-77' });
    expect(wrong.status).toBe(422);
    expect(wrong.body.errors[0].path).toBe('currentPassword');

    const ok = await http()
      .post('/v1/auth/password/change')
      .set(auth)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'Brand-new-pass-77' });
    expect(ok.status).toBe(204);
    expect((await http().get('/v1/me').set(auth)).status).toBe(200);
    const bMe = await http().get('/v1/me').set('authorization', `Bearer ${b.body.accessToken}`);
    expect(bMe.status).toBe(401);
    expect((await login(user.username, 'Brand-new-pass-77')).status).toBe(200);
  });
});

describe('audit log integrity', () => {
  it('cannot be updated or deleted, even directly', async () => {
    await expect(prisma.auditEvent.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(prisma.auditEvent.updateMany({ data: { action: 'tampered' } })).rejects.toThrow(
      /append-only/,
    );
  });
});

describe('platform endpoints', () => {
  it('health and time are public', async () => {
    expect((await http().get('/v1/health/ready')).body.status).toBe('ok');
    const t = await http().get('/v1/time');
    expect(Math.abs(Date.parse(t.body.now) - Date.now())).toBeLessThan(5_000);
  });

  it('unknown routes return problem+json 404', async () => {
    const res = await http().get('/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});
