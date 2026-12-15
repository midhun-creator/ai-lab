import { Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  ErrorCode,
  RESET_CODE_LENGTH,
  type ForgotPasswordResponse,
  type VerifyResetCodeResponse,
} from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { env } from '../config/env.js';
import { AuditService } from '../audit/audit.service.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { LoginThrottle } from './login-throttle.js';
import { PasswordService } from './password.service.js';

const MINUTE = 60_000;
/** How long an e-mailed code stays valid. */
export const CODE_TTL_MS = 10 * MINUTE;
/** Guesses allowed per code (the correct one included); the code then locks. */
export const MAX_ATTEMPTS = 5;
/** Minimum gap between two codes for one account. */
export const RESEND_COOLDOWN_MS = MINUTE;
/** Codes one account can receive per hour. */
export const MAX_SENDS_PER_HOUR = 5;
/** How long the verified ticket allows setting a new password. */
export const RESET_TTL_MS = 15 * MINUTE;

const GENERIC: ForgotPasswordResponse = {
  resendAfterSec: RESEND_COOLDOWN_MS / 1000,
  expiresInSec: CODE_TTL_MS / 1000,
};

const codeErrors = {
  incorrect(left: number) {
    const message = `That code is incorrect. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`;
    return AppError.validation([{ path: 'code', code: 'incorrect', message }], message);
  },
  expired() {
    const message = 'This code has expired or is no longer valid. Send a new code.';
    return AppError.validation([{ path: 'code', code: 'expired', message }], message);
  },
  locked() {
    const message = 'Too many incorrect attempts. Send a new code to try again.';
    return AppError.validation([{ path: 'code', code: 'locked', message }], message);
  },
};

function resetExpired() {
  const message = 'Your verification has expired. Please start again.';
  return AppError.validation([{ path: 'resetToken', code: 'expired', message }], message);
}

/**
 * Forgot-password flow: e-mail a one-time code, exchange the verified code for a short-lived
 * ticket, then set a new password with that ticket.
 *
 * Every response for an address without an active account matches a real one (same body,
 * same errors, same attempt counts), so the flow never reveals who has an account.
 */
@Injectable()
export class PasswordResetService {
  private readonly phantoms = new PhantomCodes();

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly throttle: LoginThrottle,
    private readonly settings: SettingsService,
  ) {}

  private async sender(institutionId: string) {
    const { email } = await this.settings.get(institutionId);
    return MailService.sender(email.fromName, email.replyTo);
  }

  // ───────────────────────── Step 1: send a code ─────────────────────────

  requestCode(email: string, meta: RequestMeta): Promise<ForgotPasswordResponse> {
    return evenTiming(() => this.sendCode(email, meta));
  }

  private async sendCode(email: string, meta: RequestMeta): Promise<ForgotPasswordResponse> {
    const user = await this.findActiveUser(email);
    if (!user) {
      this.phantoms.issue(email);
      return GENERIC;
    }

    const code = randomInt(0, 10 ** RESET_CODE_LENGTH)
      .toString()
      .padStart(RESET_CODE_LENGTH, '0');

    const sent = await this.prisma.$transaction(async (tx) => {
      // One request at a time per account, so double clicks and parallel requests cannot both send.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}, 0))`;
      const now = Date.now();
      const recent = await tx.passwordResetCode.findMany({
        where: { userId: user.id, createdAt: { gt: new Date(now - 60 * MINUTE) } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      // Too soon or too many: answer as usual and keep the code already sent.
      if (recent[0] && now - recent[0].createdAt.getTime() < RESEND_COOLDOWN_MS) return false;
      if (recent.length >= MAX_SENDS_PER_HOUR) {
        await this.audit.record(
          {
            institutionId: user.institutionId,
            actorId: user.id,
            action: 'auth.password.reset_throttled',
            entityType: 'user',
            entityId: user.id,
            ip: meta.ip,
            traceId: meta.traceId,
          },
          tx,
        );
        return false;
      }
      // A new code replaces any earlier one.
      await tx.passwordResetCode.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: new Date(now) },
      });
      await tx.passwordResetCode.create({
        data: {
          userId: user.id,
          codeHash: hashCode(user.id, code),
          expiresAt: new Date(now + CODE_TTL_MS),
          ip: meta.ip,
        },
      });
      await this.audit.record(
        {
          institutionId: user.institutionId,
          actorId: user.id,
          action: 'auth.password.reset_requested',
          entityType: 'user',
          entityId: user.id,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return true;
    });

    if (sent) {
      // Not awaited: the response time must not depend on whether the account exists.
      this.mail.sendInBackground(
        { ...codeEmail(user.email, user.fullName, code), ...(await this.sender(user.institutionId)) },
        'password reset code',
      );
    }
    return GENERIC;
  }

  // ───────────────────────── Step 2: verify the code ─────────────────────────

  verifyCode(email: string, code: string, meta: RequestMeta): Promise<VerifyResetCodeResponse> {
    return evenTiming(() => this.checkCode(email, code, meta));
  }

  private async checkCode(
    email: string,
    code: string,
    meta: RequestMeta,
  ): Promise<VerifyResetCodeResponse> {
    const user = await this.findActiveUser(email);
    if (!user) return this.phantoms.verify(email);

    const row = await this.prisma.passwordResetCode.findFirst({
      where: { userId: user.id, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!row || row.expiresAt.getTime() <= Date.now()) throw codeErrors.expired();
    if (row.attempts >= MAX_ATTEMPTS) throw codeErrors.locked();

    // Count the guess before checking it, atomically, so parallel guesses cannot exceed the limit.
    const counted = await this.prisma.passwordResetCode.updateMany({
      where: { id: row.id, consumedAt: null, attempts: { lt: MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) throw codeErrors.locked();

    if (!safeEqual(hashCode(user.id, code), row.codeHash)) {
      const left = MAX_ATTEMPTS - (row.attempts + 1);
      if (left > 0) throw codeErrors.incorrect(left);
      await this.audit.record({
        institutionId: user.institutionId,
        actorId: user.id,
        action: 'auth.password.reset_locked',
        entityType: 'user',
        entityId: user.id,
        ip: meta.ip,
        traceId: meta.traceId,
      });
      throw codeErrors.locked();
    }

    const resetToken = randomBytes(32).toString('base64url');
    await this.prisma.$transaction(async (tx) => {
      // Single use: only one request can consume the code, even if two arrive together.
      const consumed = await tx.passwordResetCode.updateMany({
        where: { id: row.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) throw codeErrors.expired();
      await tx.authToken.updateMany({
        where: { userId: user.id, purpose: 'PASSWORD_RESET', usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.authToken.create({
        data: {
          userId: user.id,
          purpose: 'PASSWORD_RESET',
          tokenHash: hashToken(resetToken),
          expiresAt: new Date(Date.now() + RESET_TTL_MS),
        },
      });
      await this.audit.record(
        {
          institutionId: user.institutionId,
          actorId: user.id,
          action: 'auth.password.reset_verified',
          entityType: 'user',
          entityId: user.id,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    return { resetToken, expiresInSec: RESET_TTL_MS / 1000 };
  }

  // ───────────────────────── Step 3: set the new password ─────────────────────────

  async resetPassword(resetToken: string, newPassword: string, meta: RequestMeta): Promise<void> {
    const ticket = await this.prisma.authToken.findUnique({
      where: { tokenHash: hashToken(resetToken) },
      include: { user: true },
    });
    if (
      !ticket ||
      ticket.purpose !== 'PASSWORD_RESET' ||
      ticket.usedAt ||
      ticket.expiresAt.getTime() <= Date.now()
    ) {
      throw resetExpired();
    }
    const { user } = ticket;
    if (user.status !== 'ACTIVE') throw new AppError(ErrorCode.ACCOUNT_SUSPENDED);
    await this.settings.assertPassword(user.institutionId, newPassword);
    if (await this.passwords.verify(user.passwordHash, newPassword)) {
      throw AppError.validation([
        {
          path: 'newPassword',
          code: 'same',
          message: 'This is your current password. Choose a new one.',
        },
      ]);
    }

    const hash = await this.passwords.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const used = await tx.authToken.updateMany({
        where: { id: ticket.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (used.count !== 1) throw resetExpired();
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: hash } });
      // Whoever knew the old password is signed out everywhere.
      await tx.userSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.passwordResetCode.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: now },
      });
      await this.audit.record(
        {
          institutionId: user.institutionId,
          actorId: user.id,
          action: 'auth.password.reset',
          entityType: 'user',
          entityId: user.id,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });

    // Failed sign-ins before the reset should not keep the account locked.
    this.throttle.recordSuccess(user.username);
    this.throttle.recordSuccess(user.email);
    this.mail.sendInBackground(
      { ...changedEmail(user.email, user.fullName), ...(await this.sender(user.institutionId)) },
      'password changed',
    );
  }

  // ───────────────────────── helpers ─────────────────────────

  private findActiveUser(email: string) {
    return this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' }, status: 'ACTIVE' },
    });
  }
}

/**
 * Mirrors the code rules for addresses without an account, so their answers match real ones.
 * In memory for a single API instance, like LoginThrottle; moves to Redis when scaled out.
 */
class PhantomCodes {
  private readonly entries = new Map<
    string,
    { sentAt: number[]; expiresAt: number; attempts: number }
  >();

  issue(email: string, now = Date.now()) {
    this.prune(now);
    const e = this.entries.get(email) ?? { sentAt: [], expiresAt: 0, attempts: 0 };
    e.sentAt = e.sentAt.filter((t) => now - t < 60 * MINUTE);
    const last = e.sentAt.at(-1);
    if (
      (last === undefined || now - last >= RESEND_COOLDOWN_MS) &&
      e.sentAt.length < MAX_SENDS_PER_HOUR
    ) {
      e.sentAt.push(now);
      e.expiresAt = now + CODE_TTL_MS;
      e.attempts = 0;
    }
    this.entries.set(email, e);
  }

  verify(email: string, now = Date.now()): never {
    const e = this.entries.get(email);
    if (!e || e.expiresAt <= now) throw codeErrors.expired();
    if (e.attempts >= MAX_ATTEMPTS) throw codeErrors.locked();
    e.attempts += 1;
    const left = MAX_ATTEMPTS - e.attempts;
    throw left > 0 ? codeErrors.incorrect(left) : codeErrors.locked();
  }

  private prune(now: number) {
    if (this.entries.size < 10_000) return;
    for (const [k, e] of this.entries) {
      if (now - (e.sentAt.at(-1) ?? 0) > 60 * MINUTE) this.entries.delete(k);
    }
  }
}

/**
 * Runs `fn` and answers no sooner than RESET_MIN_RESPONSE_MS, success or error. A registered
 * address does real work (database writes, hashing) and an unknown one does almost none, so
 * without this the response time alone would reveal who has an account.
 */
async function evenTiming<T>(fn: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    return await fn();
  } finally {
    const wait = env().RESET_MIN_RESPONSE_MS - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait + randomInt(0, 25)));
  }
}

/** Keyed by the server secret: a leaked database alone is not enough to brute-force codes. */
function hashCode(userId: string, code: string) {
  return createHmac('sha256', env().JWT_SECRET)
    .update(`password-reset:${userId}:${code}`)
    .digest('hex');
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function layout(body: string) {
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#1a1a1a;line-height:1.5">${body}<p style="margin-top:32px;font-size:13px;color:#6b6b6b">AI LAB · This is an automatic message, please do not reply.</p></div>`;
}

function codeEmail(to: string, name: string, code: string) {
  const minutes = CODE_TTL_MS / MINUTE;
  return {
    to,
    subject: `${code} is your AI LAB verification code`,
    text: `Hi ${name},\n\nUse this code to reset your AI LAB password:\n\n${code}\n\nIt expires in ${minutes} minutes and can be used once. If you did not ask to reset your password, you can ignore this e-mail; your password stays the same.\n`,
    html: layout(
      `<p>Hi ${escapeHtml(name)},</p><p>Use this code to reset your AI LAB password:</p><p style="font-size:32px;font-weight:600;letter-spacing:8px;margin:24px 0">${code}</p><p>It expires in ${minutes} minutes and can be used once.</p><p style="color:#6b6b6b">If you did not ask to reset your password, you can ignore this e-mail; your password stays the same.</p>`,
    ),
  };
}

function changedEmail(to: string, name: string) {
  return {
    to,
    subject: 'Your AI LAB password was changed',
    text: `Hi ${name},\n\nThe password for your AI LAB account was just changed, and every device was signed out.\n\nIf this was not you, contact your department administrator straight away.\n`,
    html: layout(
      `<p>Hi ${escapeHtml(name)},</p><p>The password for your AI LAB account was just changed, and every device was signed out.</p><p><strong>If this was not you</strong>, contact your department administrator straight away.</p>`,
    ),
  };
}
