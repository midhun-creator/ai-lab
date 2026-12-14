import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ATTEMPTS, MAX_SENDS_PER_HOUR } from '../src/auth/password-reset.service.js';
import { MailService, type MailMessage } from '../src/mail/mail.service.js';
import { resetEnvCache } from '../src/config/env.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { startTestApp } from './app.js';
import { makeInstitution, TEST_PASSWORD } from './factory.js';

let app: NestFastifyApplication;
let prisma: PrismaService;
let http: Awaited<ReturnType<typeof startTestApp>>['http'];
let fx: Awaited<ReturnType<typeof makeInstitution>>;
let outbox: MailMessage[] = [];

const NEW_PASSWORD = 'Brand-new-pass-77';

beforeAll(async () => {
  ({ app, prisma, http } = await startTestApp());
  fx = await makeInstitution(prisma);
  // Capture e-mails instead of sending them.
  vi.spyOn(app.get(MailService), 'send').mockImplementation(async (m) => {
    outbox.push(m);
  });
});
beforeEach(() => {
  outbox = [];
});
afterAll(async () => {
  await app?.close();
});

const forgot = (email: unknown) => http().post('/v1/auth/password/forgot').send({ email });
const verify = (email: string, code: string) =>
  http().post('/v1/auth/password/verify').send({ email, code });
const reset = (resetToken: unknown, newPassword = NEW_PASSWORD, confirmPassword = newPassword) =>
  http().post('/v1/auth/password/reset').send({ resetToken, newPassword, confirmPassword });
const login = (identifier: string, password: string) =>
  http().post('/v1/auth/login').send({ identifier, password });

function codeSentTo(email: string) {
  const mails = outbox.filter((m) => m.to === email);
  const code = mails.at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error(`No code e-mailed to ${email}`);
  return code;
}
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

/** Moves an account's codes into the past, as if `ms` had passed. */
async function age(userId: string, ms: number) {
  await prisma.$executeRaw`UPDATE password_reset_codes SET created_at = created_at - ${ms} * interval '1 millisecond', expires_at = expires_at - ${ms} * interval '1 millisecond' WHERE user_id = ${userId}::uuid`;
}

async function verifiedTicket(email: string) {
  await forgot(email);
  const res = await verify(email, codeSentTo(email));
  expect(res.status).toBe(200);
  return res.body.resetToken as string;
}

describe('POST /v1/auth/password/forgot', () => {
  it('rejects malformed e-mail addresses', async () => {
    for (const email of ['', 'not-an-email', 'a@', '@b.co', 42, 'x'.repeat(250) + '@b.co']) {
      const res = await forgot(email);
      expect(res.status).toBe(422);
      expect(res.body.errors[0].path).toBe('email');
    }
    expect(outbox).toHaveLength(0);
  });

  it('e-mails a 6-digit code to a registered address, case-insensitively, and never returns it', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const res = await forgot(`  ${user.email.toUpperCase()} `);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ resendAfterSec: 60, expiresInSec: 600 });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(user.email);
    const code = codeSentTo(user.email);
    expect(JSON.stringify(res.body)).not.toContain(code);
    // Only a keyed hash is stored.
    const row = await prisma.passwordResetCode.findFirstOrThrow({ where: { userId: user.id } });
    expect(row.codeHash).not.toContain(code);
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('answers identically for unknown, suspended and invited addresses, and sends nothing', async () => {
    const real = await fx.makeUser();
    const realRes = await forgot(real.email);
    outbox = [];
    const suspended = await fx.makeUser({ status: 'SUSPENDED' });
    const invited = await fx.makeUser({ status: 'INVITED' });
    for (const email of ['nobody@test.example.edu', suspended.email, invited.email]) {
      const res = await forgot(email);
      expect(res.status).toBe(realRes.status);
      expect(res.body).toEqual(realRes.body);
    }
    expect(outbox).toHaveLength(0);
  });

  it('enforces the resend cooldown and replaces the old code with a new one', async () => {
    const user = await fx.makeUser();
    await forgot(user.email);
    const first = codeSentTo(user.email);

    await forgot(user.email); // within the cooldown: same answer, no new e-mail
    expect(outbox).toHaveLength(1);

    await age(user.id, 61_000);
    await forgot(user.email);
    expect(outbox).toHaveLength(2);
    const second = codeSentTo(user.email);

    // The first code no longer works; the newest does.
    if (first !== second) expect((await verify(user.email, first)).status).toBe(422);
    expect((await verify(user.email, second)).status).toBe(200);
  });

  it(`caps codes at ${MAX_SENDS_PER_HOUR} per hour`, async () => {
    const user = await fx.makeUser();
    for (let i = 0; i < MAX_SENDS_PER_HOUR + 2; i++) {
      expect((await forgot(user.email)).status).toBe(202);
      await age(user.id, 61_000);
    }
    expect(outbox).toHaveLength(MAX_SENDS_PER_HOUR);
  });

  it('sends only one code when the same request arrives several times at once', async () => {
    const user = await fx.makeUser();
    const results = await Promise.all(Array.from({ length: 5 }, () => forgot(user.email)));
    expect(results.every((r) => r.status === 202)).toBe(true);
    expect(outbox).toHaveLength(1);
    expect(await prisma.passwordResetCode.count({ where: { userId: user.id } })).toBe(1);
  });
});

describe('response timing', () => {
  it('takes the same minimum time for registered and unknown addresses', async () => {
    const user = await fx.makeUser();
    process.env.RESET_MIN_RESPONSE_MS = '200';
    resetEnvCache();
    try {
      const time = async (fn: () => Promise<unknown>) => {
        const t = Date.now();
        await fn();
        return Date.now() - t;
      };
      for (const ms of [
        await time(() => forgot(user.email)),
        await time(() => forgot('unknown-timing@test.example.edu')),
        await time(() => verify(user.email, '123456')),
        await time(() => verify('unknown-timing@test.example.edu', '123456')),
      ]) {
        expect(ms).toBeGreaterThanOrEqual(195);
      }
    } finally {
      process.env.RESET_MIN_RESPONSE_MS = '0';
      resetEnvCache();
    }
  });
});

describe('POST /v1/auth/password/verify', () => {
  it('validates the code format', async () => {
    for (const code of ['', '12345', '1234567', 'abcdef', '12 456']) {
      const res = await verify('a@b.co', code);
      expect(res.status).toBe(422);
      expect(res.body.errors[0].path).toBe('code');
    }
  });

  it('counts wrong guesses and locks the code, even against the right one afterwards', async () => {
    const user = await fx.makeUser();
    await forgot(user.email);
    const code = codeSentTo(user.email);
    for (let left = MAX_ATTEMPTS - 1; left > 0; left--) {
      const res = await verify(user.email, wrong(code));
      expect(res.status).toBe(422);
      expect(res.body.errors[0]).toMatchObject({ path: 'code', code: 'incorrect' });
      expect(res.body.errors[0].message).toContain(`${left} attempt`);
    }
    const last = await verify(user.email, wrong(code));
    expect(last.body.errors[0].code).toBe('locked');
    const right = await verify(user.email, code);
    expect(right.status).toBe(422);
    expect(right.body.errors[0].code).toBe('locked');
  });

  it('cannot exceed the attempt limit with parallel guesses', async () => {
    const user = await fx.makeUser();
    await forgot(user.email);
    const code = codeSentTo(user.email);
    await Promise.all(Array.from({ length: 12 }, () => verify(user.email, wrong(code))));
    const row = await prisma.passwordResetCode.findFirstOrThrow({ where: { userId: user.id } });
    expect(row.attempts).toBe(MAX_ATTEMPTS);
    expect((await verify(user.email, code)).body.errors[0].code).toBe('locked');
  });

  it('rejects an expired code', async () => {
    const user = await fx.makeUser();
    await forgot(user.email);
    const code = codeSentTo(user.email);
    await age(user.id, 10 * 60_000 + 1);
    const res = await verify(user.email, code);
    expect(res.status).toBe(422);
    expect(res.body.errors[0].code).toBe('expired');
  });

  it('rejects a code that was never requested', async () => {
    const user = await fx.makeUser();
    const res = await verify(user.email, '123456');
    expect(res.body.errors[0].code).toBe('expired');
  });

  it('accepts the right code once only, and only one of two simultaneous attempts', async () => {
    const user = await fx.makeUser();
    await forgot(user.email);
    const code = codeSentTo(user.email);
    const [a, b] = await Promise.all([verify(user.email, code), verify(user.email, code)]);
    expect([a.status, b.status].sort()).toEqual([200, 422]);
    const ok = a.status === 200 ? a : b;
    expect(ok.body.resetToken).toMatch(/^[\w-]{43}$/);
    expect(ok.body.expiresInSec).toBe(900);
    expect((await verify(user.email, code)).body.errors[0].code).toBe('expired');
  });

  it('gives an unknown address the same answers as a real one', async () => {
    const user = await fx.makeUser();
    const ghost = 'ghost@test.example.edu';
    const { traceId: _a, ...ghostBody } = (await verify(ghost, '123456')).body;
    const { traceId: _b, ...realBody } = (await verify(user.email, '123456')).body;
    expect(ghostBody).toEqual(realBody);

    await forgot(user.email);
    await forgot(ghost);
    const code = codeSentTo(user.email);
    for (let i = 0; i < MAX_ATTEMPTS + 1; i++) {
      const realRes = await verify(user.email, wrong(code));
      const ghostRes = await verify(ghost, wrong(code));
      expect(ghostRes.status).toBe(realRes.status);
      expect(ghostRes.body.errors).toEqual(realRes.body.errors);
    }
  });
});

describe('POST /v1/auth/password/reset', () => {
  it('cannot be reached without a verified code', async () => {
    for (const token of [undefined, '', 'x'.repeat(43), 'a'.repeat(200)]) {
      const res = await reset(token);
      expect(res.status).toBe(422);
      expect(res.body.errors.map((e: { path: string }) => e.path)).toContain('resetToken');
    }
  });

  it('enforces password strength and matching confirmation', async () => {
    const user = await fx.makeUser();
    const ticket = await verifiedTicket(user.email);
    const cases: [string, string, string][] = [
      ['short1', 'short1', 'newPassword'],
      ['onlyletterslong', 'onlyletterslong', 'newPassword'],
      ['1234567890123', '1234567890123', 'newPassword'],
      [NEW_PASSWORD, `${NEW_PASSWORD}x`, 'confirmPassword'],
      [TEST_PASSWORD, TEST_PASSWORD, 'newPassword'], // same as the current password
    ];
    for (const [pw, confirm, path] of cases) {
      const res = await reset(ticket, pw, confirm);
      expect(res.status).toBe(422);
      expect(res.body.errors.map((e: { path: string }) => e.path)).toContain(path);
    }
    // Rejected attempts do not use up the ticket.
    expect((await reset(ticket)).status).toBe(204);
  });

  it('changes the password, signs out every device, and works only once', async () => {
    const user = await fx.makeUser({ role: 'STUDENT' });
    const before = await login(user.username, TEST_PASSWORD);
    expect(before.status).toBe(200);
    const oldAccess = before.body.accessToken as string;

    const ticket = await verifiedTicket(user.email);
    outbox = [];
    expect((await reset(ticket)).status).toBe(204);

    // Old sessions are gone.
    const me = await http().get('/v1/me').set('authorization', `Bearer ${oldAccess}`);
    expect(me.status).toBe(401);
    // Old password fails, new one works.
    expect((await login(user.username, TEST_PASSWORD)).status).toBe(401);
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
    // The ticket cannot be replayed.
    const again = await reset(ticket, 'Another-pass-99');
    expect(again.status).toBe(422);
    expect(again.body.errors[0]).toMatchObject({ path: 'resetToken', code: 'expired' });
    // A security notice goes out, without any code in it.
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.subject).toMatch(/password was changed/);
    // Audit trail.
    const actions = (
      await prisma.auditEvent.findMany({ where: { actorId: user.id }, select: { action: true } })
    ).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'auth.password.reset_requested',
        'auth.password.reset_verified',
        'auth.password.reset',
      ]),
    );
  });

  it('rejects an expired ticket', async () => {
    const user = await fx.makeUser();
    const ticket = await verifiedTicket(user.email);
    await prisma.authToken.updateMany({
      where: { userId: user.id, purpose: 'PASSWORD_RESET' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await reset(ticket);
    expect(res.status).toBe(422);
    expect(res.body.errors[0].code).toBe('expired');
  });

  it('accepts only one of two simultaneous resets with the same ticket', async () => {
    const user = await fx.makeUser();
    const ticket = await verifiedTicket(user.email);
    const [a, b] = await Promise.all([reset(ticket), reset(ticket, 'Other-new-pass-55')]);
    expect([a.status, b.status].sort()).toEqual([204, 422]);
  });

  it('clears a sign-in lockout caused by failed attempts', async () => {
    const user = await fx.makeUser();
    for (let i = 0; i < 6; i++) await login(user.username, 'wrong-password-1');
    expect((await login(user.username, TEST_PASSWORD)).status).toBe(429);
    const ticket = await verifiedTicket(user.email);
    expect((await reset(ticket)).status).toBe(204);
    expect((await login(user.username, NEW_PASSWORD)).status).toBe(200);
  });
});
