import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  ErrorCode,
  type LoginResponse,
  type MeResponse,
  type RoleAssignment,
  type Session,
} from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { AuditService } from '../audit/audit.service.js';
import { PolicyService } from '../iam/policy.service.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { LoginThrottle } from './login-throttle.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

/** A rotated refresh token presented again within this window is treated as a benign race (two tabs). */
const ROTATION_GRACE_MS = 15_000;

export interface IssuedTokens {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly throttle: LoginThrottle,
    private readonly settings: SettingsService,
  ) {}

  // ─────────────────────────── Login ───────────────────────────

  async login(
    identifier: string,
    password: string,
    meta: RequestMeta,
  ): Promise<{ response: Omit<LoginResponse, 'refreshToken'>; tokens: IssuedTokens }> {
    const wait = this.throttle.retryAfter(identifier);
    if (wait > 0) {
      throw new AppError(
        ErrorCode.RATE_LIMITED,
        `Too many failed sign-in attempts. Try again in ${wait} seconds.`,
      );
    }

    const id = identifier.trim();
    // Case-insensitive lookup by username or email (matches the functional unique indexes).
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: id, mode: 'insensitive' } },
          { email: { equals: id, mode: 'insensitive' } },
        ],
      },
    });

    const ok = await this.passwords.verify(user?.passwordHash, password);
    if (!user || !ok) {
      this.throttle.recordFailure(identifier);
      await this.audit.record({
        institutionId: user?.institutionId,
        actorId: user?.id,
        action: 'auth.login.failed',
        entityType: 'user',
        entityId: user?.id,
        ip: meta.ip,
        traceId: meta.traceId,
        after: { identifier: id.slice(0, 254) },
      });
      throw new AppError(ErrorCode.INVALID_CREDENTIALS);
    }

    if (user.status !== 'ACTIVE') {
      await this.audit.record({
        institutionId: user.institutionId,
        actorId: user.id,
        action: 'auth.login.blocked',
        entityType: 'user',
        entityId: user.id,
        ip: meta.ip,
        traceId: meta.traceId,
        after: { status: user.status },
      });
      throw new AppError(ErrorCode.ACCOUNT_SUSPENDED);
    }

    this.throttle.recordSuccess(identifier);

    // Maintenance: only administrators may sign in.
    const adminRole = await this.prisma.roleAssignment.count({
      where: { userId: user.id, role: { in: ['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN'] } },
    });
    await this.settings.assertNotMaintenance(user.institutionId, adminRole > 0);

    if (this.passwords.needsRehash(user.passwordHash!)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwords.hash(password) },
      });
    }

    const tokens = await this.prisma.$transaction(async (tx) => {
      const issued = await this.createSession(
        tx,
        user.id,
        randomUUID(),
        meta,
        await this.settings.refreshTtlMs(user.institutionId),
      );
      await tx.user.update({
        where: { id: user.id },
        data: { previousLoginAt: user.lastLoginAt, lastLoginAt: new Date() },
      });
      await this.audit.record(
        {
          institutionId: user.institutionId,
          actorId: user.id,
          action: 'auth.login',
          entityType: 'user',
          entityId: user.id,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return issued;
    });

    const me = await this.me(user.id);
    return {
      response: { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, me },
      tokens,
    };
  }

  // ────────────────────────── Refresh ──────────────────────────

  async refresh(refreshToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens> {
    if (!refreshToken) throw AppError.unauthenticated();
    const hash = this.tokens.hashOpaque(refreshToken);
    const session = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: hash },
      include: { user: { select: { status: true, institutionId: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw AppError.unauthenticated('Your session has ended. Please sign in again.');
    }

    if (session.rotatedAt) {
      if (Date.now() - session.rotatedAt.getTime() <= ROTATION_GRACE_MS) {
        // Another tab/request already rotated it; the client should retry with the new cookie.
        throw AppError.unauthenticated('Session refreshed elsewhere. Retry.');
      }
      // Reuse of an old token: likely theft. Revoke the whole family.
      await this.prisma.$transaction(async (tx) => {
        await tx.userSession.updateMany({
          where: { familyId: session.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.audit.record(
          {
            institutionId: session.user.institutionId,
            actorId: session.userId,
            action: 'auth.refresh.reuse_detected',
            entityType: 'session',
            entityId: session.familyId,
            ip: meta.ip,
            traceId: meta.traceId,
          },
          tx,
        );
      });
      throw AppError.unauthenticated('Your session has ended. Please sign in again.');
    }

    if (session.user.status !== 'ACTIVE') {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new AppError(ErrorCode.ACCOUNT_SUSPENDED);
    }

    return this.prisma.$transaction(async (tx) => {
      // Conditional update guards against two concurrent refreshes both succeeding.
      const marked = await tx.userSession.updateMany({
        where: { id: session.id, rotatedAt: null, revokedAt: null },
        data: { rotatedAt: new Date() },
      });
      if (marked.count !== 1) throw AppError.unauthenticated('Session refreshed elsewhere. Retry.');
      return this.createSession(
        tx,
        session.userId,
        session.familyId,
        meta,
        await this.settings.refreshTtlMs(session.user.institutionId),
      );
    });
  }

  // ─────────────────────────── Logout ──────────────────────────

  async logout(principal: Principal, meta: RequestMeta) {
    await this.revokeFamilyOf(principal.sessionId);
    await this.audit.record({
      institutionId: principal.institutionId,
      actorId: principal.userId,
      action: 'auth.logout',
      entityType: 'session',
      entityId: principal.sessionId,
      ip: meta.ip,
      traceId: meta.traceId,
    });
  }

  // ───────────────────────── Sessions ──────────────────────────

  async listSessions(principal: Principal): Promise<Session[]> {
    const current = await this.prisma.userSession.findUnique({
      where: { id: principal.sessionId },
      select: { familyId: true },
    });
    const rows = await this.prisma.userSession.findMany({
      where: {
        userId: principal.userId,
        revokedAt: null,
        rotatedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastUsedAt: 'desc' },
    });
    return rows.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ip: s.ip,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
      current: s.familyId === current?.familyId,
    }));
  }

  async revokeSession(principal: Principal, sessionId: string, meta: RequestMeta) {
    const s = await this.prisma.userSession.findUnique({ where: { id: sessionId } });
    if (!s || s.userId !== principal.userId) throw AppError.notFound('Session');
    await this.revokeFamilyOf(s.id);
    await this.audit.record({
      institutionId: principal.institutionId,
      actorId: principal.userId,
      action: 'auth.session.revoked',
      entityType: 'session',
      entityId: s.familyId,
      ip: meta.ip,
      traceId: meta.traceId,
    });
  }

  async changePassword(
    principal: Principal,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: principal.userId } });
    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      throw AppError.validation([
        { path: 'currentPassword', code: 'invalid', message: 'Current password is incorrect.' },
      ]);
    }
    await this.settings.assertPassword(user.institutionId, newPassword);
    if (currentPassword === newPassword) {
      throw AppError.validation([
        { path: 'newPassword', code: 'same', message: 'Choose a password you have not just used.' },
      ]);
    }
    const hash = await this.passwords.hash(newPassword);
    const current = await this.prisma.userSession.findUniqueOrThrow({
      where: { id: principal.sessionId },
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: hash } });
      // Sign out every other device.
      await tx.userSession.updateMany({
        where: { userId: user.id, familyId: { not: current.familyId }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record(
        {
          institutionId: user.institutionId,
          actorId: user.id,
          action: 'auth.password.changed',
          entityType: 'user',
          entityId: user.id,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
  }

  // ───────────────────── Request authentication ─────────────────────

  /** Resolves a bearer token to a principal. Roles and status come from the database, never the token. */
  async authenticate(accessToken: string): Promise<Principal> {
    const claims = await this.tokens.verifyAccess(accessToken);
    const session = await this.prisma.userSession.findUnique({
      where: { id: claims.sid },
      include: {
        user: {
          select: {
            id: true,
            status: true,
            institutionId: true,
            roleAssignments: { select: { role: true, scopeType: true, scopeId: true } },
          },
        },
      },
    });
    // A rotated session's access tokens stay valid until they expire (≤ 15 min); revoked ones do not.
    if (!session || session.revokedAt || session.userId !== claims.sub) {
      throw AppError.unauthenticated('Your session has ended. Please sign in again.');
    }
    if (session.user.status !== 'ACTIVE') throw new AppError(ErrorCode.ACCOUNT_SUSPENDED);

    return this.policy.buildPrincipal({
      userId: session.user.id,
      sessionId: session.id,
      institutionId: session.user.institutionId,
      roles: session.user.roleAssignments as RoleAssignment[],
    });
  }

  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        institution: true,
        roleAssignments: { select: { role: true, scopeType: true, scopeId: true } },
      },
    });
    const roles = user.roleAssignments as RoleAssignment[];
    const principal = this.policy.buildPrincipal({
      userId: user.id,
      sessionId: '',
      institutionId: user.institutionId,
      roles,
    });
    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        status: user.status,
      },
      institution: {
        id: user.institution.id,
        name: user.institution.name,
        code: user.institution.code,
        timezone: user.institution.timezone,
      },
      roles,
      permissions: this.policy.effectivePermissions(principal),
      previousLoginAt: user.previousLoginAt?.toISOString() ?? null,
      ...(await this.settings.get(user.institutionId).then((s) => ({
        access: s.access,
        maintenance: s.maintenance,
        policy: { ...s.academic, experimentLanguage: s.defaults.experimentLanguage },
      }))),
    };
  }

  // ─────────────────────────── helpers ───────────────────────────

  private async createSession(
    tx: Tx,
    userId: string,
    familyId: string,
    meta: RequestMeta,
    ttlMs = this.tokens.refreshTtlMs,
  ): Promise<IssuedTokens> {
    const { token, hash } = this.tokens.newRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + ttlMs);
    const session = await tx.userSession.create({
      data: {
        userId,
        familyId,
        refreshTokenHash: hash,
        userAgent: meta.userAgent?.slice(0, 512) ?? null,
        ip: meta.ip,
        expiresAt: refreshExpiresAt,
      },
    });
    const accessToken = await this.tokens.signAccess({ sub: userId, sid: session.id });
    return {
      accessToken,
      expiresIn: this.tokens.accessTtlSec,
      refreshToken: token,
      refreshExpiresAt,
    };
  }

  private async revokeFamilyOf(sessionId: string) {
    const s = await this.prisma.userSession.findUnique({ where: { id: sessionId } });
    if (!s) return;
    await this.prisma.userSession.updateMany({
      where: { familyId: s.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
