import { Injectable } from '@nestjs/common';
import {
  type AdminRecovery,
  type BackupItem,
  type BackupList,
  type BackupVerify,
  type CleanupResult,
  ErrorCode,
  type HealthCheck,
  type StorageInfo,
  type SystemErrorItem,
  type SystemHealth,
} from '@ailab/contracts';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { env } from '../config/env.js';
import { PolicyService } from '../iam/policy.service.js';
import type { Principal } from '../iam/principal.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StorageService } from '../storage/storage.service.js';
import { adminScope, personRef } from './admin-common.js';

const HEALTH_CACHE_MS = 30_000;
const SAFE_NAME = /^[\w.-]+$/;

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; value: T }> {
  const t = performance.now();
  const value = await fn();
  return { ms: Math.round(performance.now() - t), value };
}

function tcp(url: string, timeoutMs = 2000): Promise<void> {
  const u = new URL(url);
  const port = Number(
    u.port || (u.protocol.startsWith('redis') ? 6379 : u.protocol === 'smtps:' ? 465 : 25),
  );
  return new Promise((res, rej) => {
    const sock = connect({ host: u.hostname, port, timeout: timeoutMs });
    sock.once('connect', () => {
      sock.destroy();
      res();
    });
    sock.once('timeout', () => {
      sock.destroy();
      rej(new Error('timed out'));
    });
    sock.once('error', (e) => rej(e));
  });
}

function repoRoot() {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    dir = dirname(dir);
  }
  return process.cwd();
}

function sha256(file: string): Promise<string> {
  return new Promise((res, rej) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('end', () => res(h.digest('hex')))
      .on('error', rej);
  });
}

const describeError = (e: unknown) => {
  const m = (e as Error)?.message ?? 'unreachable';
  return m.replace(/\/\/[^@/\s]+@/g, '//***@').slice(0, 200);
};

/**
 * System administration (institution admins only): live health of every dependency,
 * storage, backups made by `pnpm backup`, server errors, data retention and sign-out of
 * everyone. Every figure is measured, never assumed; secrets are never returned.
 */
@Injectable()
export class AdminSystemService {
  private healthCache: { at: number; value: SystemHealth } | null = null;
  private readonly started = Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly policy: PolicyService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
  ) {}

  private assert(
    p: Principal,
    perm: 'system.health.read' | 'institution.manage' | 'integration.manage',
  ) {
    adminScope(p);
    if (!this.policy.can(p, perm))
      throw AppError.forbidden('This is for institution administrators.');
  }

  /* ───────────── health ───────────── */

  private async gatewayCheck(
    key: 'ai' | 'execution',
    label: string,
    url: string,
  ): Promise<HealthCheck> {
    if (!url)
      return { key, label, status: 'not_configured', latencyMs: null, detail: 'No address set.' };
    try {
      const { ms, value } = await timed(() => fetch(url, { signal: AbortSignal.timeout(3000) }));
      return {
        key,
        label,
        status: 'ok',
        latencyMs: ms,
        detail: `Answered with status ${value.status}.`,
      };
    } catch (e) {
      return { key, label, status: 'down', latencyMs: null, detail: describeError(e) };
    }
  }

  private async checks(institutionId: string): Promise<HealthCheck[]> {
    const run = async (
      key: HealthCheck['key'],
      label: string,
      fn: () => Promise<string>,
    ): Promise<HealthCheck> => {
      try {
        const { ms, value } = await timed(fn);
        return { key, label, status: 'ok', latencyMs: ms, detail: value };
      } catch (e) {
        return { key, label, status: 'down', latencyMs: null, detail: describeError(e) };
      }
    };
    const [ai, exec] = await Promise.all([
      this.settings.aiGatewayUrl(institutionId),
      this.settings.executionGatewayUrl(institutionId),
    ]);
    return Promise.all([
      run('database', 'Database', async () => {
        await this.prisma.$queryRaw`SELECT 1`;
        return 'PostgreSQL answered.';
      }),
      run('storage', 'File storage', async () => {
        const r = await this.storage.ping();
        if (!r.ok) throw new Error(`Bucket refused the request (status ${r.status}).`);
        return `Bucket "${this.storage.describe().bucket}" answered.`;
      }),
      run('mail', 'Email (SMTP)', async () => {
        await this.mail.verify();
        return 'SMTP server accepted the connection.';
      }),
      run('redis', 'Cache (Redis)', async () => {
        await tcp(env().REDIS_URL);
        return 'Port is open.';
      }),
      this.gatewayCheck('ai', 'AI gateway', ai),
      this.gatewayCheck('execution', 'Code execution gateway', exec),
    ]);
  }

  async cachedHealth(): Promise<SystemHealth> {
    if (this.healthCache && Date.now() - this.healthCache.at < HEALTH_CACHE_MS)
      return this.healthCache.value;
    const inst = await this.prisma.institution.findFirstOrThrow({ select: { id: true } });
    return this.measure(inst.id);
  }

  private async measure(institutionId: string): Promise<SystemHealth> {
    const [checks, migration, size, tables, errors24h] = await Promise.all([
      this.checks(institutionId),
      this.prisma.$queryRaw<{ migration_name: string }[]>`
        SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`.catch(
        () => [],
      ),
      this.prisma.$queryRaw<
        { size: bigint }[]
      >`SELECT pg_database_size(current_database())::bigint AS size`.catch(() => []),
      this.prisma.$queryRaw<{ name: string; rows: bigint }[]>`
        SELECT relname AS name, n_live_tup::bigint AS rows FROM pg_stat_user_tables
        WHERE relname <> '_prisma_migrations' ORDER BY n_live_tup DESC LIMIT 12`.catch(() => []),
      this.prisma.systemError.count({ where: { at: { gte: new Date(Date.now() - 864e5) } } }),
    ]);
    // Optional services (AI, execution, cache) degrade the app; database and storage take it down.
    const core = checks.filter((c) => c.key === 'database' || c.key === 'storage');
    const status: SystemHealth['status'] = core.some((c) => c.status === 'down')
      ? 'down'
      : checks.some((c) => c.status === 'down')
        ? 'degraded'
        : 'ok';
    const value: SystemHealth = {
      status,
      checkedAt: new Date().toISOString(),
      checks,
      runtime: {
        node: process.version,
        uptimeSec: Math.round((Date.now() - this.started) / 1000),
        memoryMb: Math.round(process.memoryUsage().rss / 1048576),
        environment: env().NODE_ENV,
        latestMigration: migration[0]?.migration_name ?? null,
      },
      database: {
        sizeMb: size[0] ? Math.round((Number(size[0].size) / 1048576) * 10) / 10 : 0,
        tables: tables.map((t) => ({ name: t.name, rows: Number(t.rows) })),
      },
      errors24h,
    };
    this.healthCache = { at: Date.now(), value };
    return value;
  }

  async health(p: Principal, fresh = false): Promise<SystemHealth> {
    this.assert(p, 'system.health.read');
    if (!fresh && this.healthCache && Date.now() - this.healthCache.at < HEALTH_CACHE_MS)
      return this.healthCache.value;
    return this.measure(p.institutionId);
  }

  /* ───────────── storage ───────────── */

  async storageInfo(p: Principal): Promise<StorageInfo> {
    this.assert(p, 'system.health.read');
    const [reach, groups] = await Promise.all([
      this.storage
        .ping()
        .then((r) => r.ok)
        .catch(() => false),
      this.prisma.storedFile.groupBy({ by: ['purpose'], _count: true, _sum: { sizeBytes: true } }),
    ]);
    const mb = (n: number | null) => Math.round(((n ?? 0) / 1048576) * 10) / 10;
    return {
      ...this.storage.describe(),
      reachable: reach,
      files: groups.reduce((a, g) => a + g._count, 0),
      totalMb: mb(groups.reduce((a, g) => a + (g._sum.sizeBytes ?? 0), 0)),
      byPurpose: groups.map((g) => ({
        purpose: g.purpose,
        files: g._count,
        mb: mb(g._sum.sizeBytes),
      })),
    };
  }

  /* ───────────── backups ───────────── */

  private backupDir() {
    return resolve(env().BACKUP_DIR || join(repoRoot(), 'backups'));
  }

  async backups(p: Principal): Promise<BackupList> {
    this.assert(p, 'institution.manage');
    const directory = this.backupDir();
    if (!existsSync(directory)) return { directory, available: false, backups: [] };
    const names = (await readdir(directory, { withFileTypes: true }))
      .filter((d) => d.isDirectory() && SAFE_NAME.test(d.name))
      .map((d) => d.name)
      .sort()
      .reverse()
      .slice(0, 50);
    const backups: BackupItem[] = [];
    for (const name of names) {
      const dir = join(directory, name);
      const manifest = await readFile(join(dir, 'manifest.json'), 'utf8')
        .then(
          (t) =>
            JSON.parse(t) as {
              createdAt?: string;
              latestMigration?: string | null;
              files?: Record<string, { bytes: number }>;
            },
        )
        .catch(() => null);
      const files = manifest?.files
        ? Object.entries(manifest.files).map(([n, f]) => ({ name: n, bytes: f.bytes }))
        : await Promise.all(
            (await readdir(dir)).map(async (n) => ({
              name: n,
              bytes: (await stat(join(dir, n))).size,
            })),
          );
      backups.push({
        name,
        createdAt: manifest?.createdAt ?? null,
        latestMigration: manifest?.latestMigration ?? null,
        files,
        verified: null,
      });
    }
    return { directory, available: true, backups };
  }

  /** Recomputes each file's SHA-256 and compares it with the backup's manifest. */
  async verifyBackup(p: Principal, name: string, meta: RequestMeta): Promise<BackupVerify> {
    this.assert(p, 'institution.manage');
    if (!SAFE_NAME.test(name)) throw AppError.notFound('Backup');
    const dir = join(this.backupDir(), name);
    const manifest = await readFile(join(dir, 'manifest.json'), 'utf8')
      .then((t) => JSON.parse(t) as { files?: Record<string, { bytes: number; sha256: string }> })
      .catch(() => null);
    if (!manifest?.files) throw AppError.notFound('Backup manifest');
    const files = await Promise.all(
      Object.entries(manifest.files).map(async ([n, f]) => {
        if (!SAFE_NAME.test(n)) return { name: n, ok: false, detail: 'Unexpected file name.' };
        const path = join(dir, n);
        if (!existsSync(path)) return { name: n, ok: false, detail: 'File is missing.' };
        const size = (await stat(path)).size;
        if (size !== f.bytes)
          return { name: n, ok: false, detail: `Size ${size} ≠ ${f.bytes} bytes.` };
        const h = await sha256(path);
        return h === f.sha256
          ? { name: n, ok: true, detail: 'Checksum matches.' }
          : { name: n, ok: false, detail: 'Checksum differs: the file changed or is damaged.' };
      }),
    );
    const ok = files.every((f) => f.ok);
    await this.audit.record({
      institutionId: p.institutionId,
      actorId: p.userId,
      action: 'system.backup.verified',
      entityType: 'backup',
      entityId: name,
      after: { ok },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return { name, ok, files };
  }

  /* ───────────── errors ───────────── */

  async errors(p: Principal): Promise<SystemErrorItem[]> {
    this.assert(p, 'system.health.read');
    const rows = await this.prisma.systemError.findMany({ orderBy: { at: 'desc' }, take: 100 });
    return rows.map((e) => ({
      id: e.id,
      at: e.at.toISOString(),
      method: e.method,
      path: e.path,
      status: e.status,
      message: e.message,
      traceId: e.traceId,
    }));
  }

  async clearErrors(p: Principal, meta: RequestMeta) {
    this.assert(p, 'institution.manage');
    const r = await this.prisma.systemError.deleteMany({});
    await this.audit.record({
      institutionId: p.institutionId,
      actorId: p.userId,
      action: 'system.errors.cleared',
      entityType: 'system',
      after: { deleted: r.count },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return { deleted: r.count };
  }

  /* ───────────── retention ───────────── */

  /** Deletes what the retention settings say is old. Audit events are never deleted. */
  async cleanup(p: Principal, meta: RequestMeta): Promise<CleanupResult> {
    this.assert(p, 'institution.manage');
    const r = (await this.settings.get(p.institutionId)).retention;
    const ago = (days: number) => new Date(Date.now() - days * 864e5);
    const [sessions, notifications, errors] = await this.prisma.$transaction([
      this.prisma.userSession.deleteMany({
        where: {
          user: { institutionId: p.institutionId },
          OR: [
            { revokedAt: { lt: ago(r.sessionsDays) } },
            { expiresAt: { lt: ago(r.sessionsDays) } },
          ],
        },
      }),
      this.prisma.notification.deleteMany({
        where: {
          user: { institutionId: p.institutionId },
          readAt: { not: null },
          createdAt: { lt: ago(r.notificationsDays) },
        },
      }),
      this.prisma.systemError.deleteMany({ where: { at: { lt: ago(r.errorsDays) } } }),
    ]);
    const result = {
      sessions: sessions.count,
      notifications: notifications.count,
      errors: errors.count,
    };
    await this.audit.record({
      institutionId: p.institutionId,
      actorId: p.userId,
      action: 'system.retention.cleanup',
      entityType: 'system',
      after: { ...result, rules: r },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return result;
  }

  /** What retention would delete now, without deleting. */
  async retentionPreview(p: Principal): Promise<CleanupResult> {
    this.assert(p, 'institution.manage');
    const r = (await this.settings.get(p.institutionId)).retention;
    const ago = (days: number) => new Date(Date.now() - days * 864e5);
    const [sessions, notifications, errors] = await Promise.all([
      this.prisma.userSession.count({
        where: {
          user: { institutionId: p.institutionId },
          OR: [
            { revokedAt: { lt: ago(r.sessionsDays) } },
            { expiresAt: { lt: ago(r.sessionsDays) } },
          ],
        },
      }),
      this.prisma.notification.count({
        where: {
          user: { institutionId: p.institutionId },
          readAt: { not: null },
          createdAt: { lt: ago(r.notificationsDays) },
        },
      }),
      this.prisma.systemError.count({ where: { at: { lt: ago(r.errorsDays) } } }),
    ]);
    return { sessions, notifications, errors };
  }

  /* ───────────── integrations and email ───────────── */

  async testIntegration(
    p: Principal,
    kind: 'ai' | 'execution',
    meta: RequestMeta,
  ): Promise<HealthCheck> {
    this.assert(p, 'integration.manage');
    const url =
      kind === 'ai'
        ? await this.settings.aiGatewayUrl(p.institutionId)
        : await this.settings.executionGatewayUrl(p.institutionId);
    const r = await this.gatewayCheck(
      kind,
      kind === 'ai' ? 'AI gateway' : 'Code execution gateway',
      url,
    );
    await this.audit.record({
      institutionId: p.institutionId,
      actorId: p.userId,
      action: 'system.integration.tested',
      entityType: 'integration',
      entityId: kind,
      after: { status: r.status },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return r;
  }

  /** Sends a test message to the administrator's own address. */
  async testEmail(p: Principal, meta: RequestMeta) {
    this.assert(p, 'institution.manage');
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: p.userId } });
    const { email } = await this.settings.get(p.institutionId);
    try {
      await this.mail.send({
        to: me.email,
        subject: 'AI LAB test email',
        text: `This is a test from AI LAB, sent by ${me.fullName} from Admin → System. Email works.`,
        html: `<p>This is a test from AI LAB, sent by ${me.fullName.replace(/[<>&]/g, '')} from Admin → System.</p><p>Email works.</p>`,
        ...MailService.sender(email.fromName, email.replyTo),
      });
    } catch (e) {
      throw new AppError(
        ErrorCode.SERVICE_UNAVAILABLE,
        `The mail server refused: ${describeError(e)}`,
      );
    }
    await this.audit.record({
      institutionId: p.institutionId,
      actorId: p.userId,
      action: 'system.email.tested',
      entityType: 'system',
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return { to: me.email };
  }

  /* ───────────── security operations ───────────── */

  /** Ends every sign-in in the institution except the caller's own. */
  async signOutEveryone(p: Principal, meta: RequestMeta) {
    this.assert(p, 'institution.manage');
    const r = await this.prisma.$transaction(async (tx) => {
      const res = await tx.userSession.updateMany({
        where: {
          revokedAt: null,
          id: { not: p.sessionId },
          user: { institutionId: p.institutionId },
        },
        data: { revokedAt: new Date() },
      });
      await this.audit.record(
        {
          institutionId: p.institutionId,
          actorId: p.userId,
          action: 'system.sessions.revoked_all',
          entityType: 'system',
          after: { revoked: res.count },
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
      return res.count;
    });
    return { revoked: r };
  }

  /** Everything archived or suspended, so it can be brought back (admin → System → Recovery). */
  async recovery(p: Principal): Promise<AdminRecovery> {
    this.assert(p, 'institution.manage');
    const inst = p.institutionId;
    const [users, departments, programs, batches] = await Promise.all([
      this.prisma.user.findMany({
        where: { institutionId: inst, status: { in: ['SUSPENDED', 'ARCHIVED'] } },
        select: { id: true, fullName: true, username: true, status: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      this.prisma.department.findMany({
        where: { institutionId: inst, archivedAt: { not: null } },
      }),
      this.prisma.program.findMany({
        where: { archivedAt: { not: null }, department: { institutionId: inst } },
        include: { department: true },
      }),
      this.prisma.batch.findMany({
        where: { archivedAt: { not: null }, program: { department: { institutionId: inst } } },
        include: { program: true, _count: { select: { students: true } } },
        orderBy: { archivedAt: 'desc' },
      }),
    ]);
    return {
      users: users.map((u) => ({
        ...personRef(u),
        status: u.status,
        since: u.updatedAt.toISOString(),
      })),
      departments: departments.map((d) => ({
        id: d.id,
        label: `${d.code} · ${d.name}`,
        since: d.archivedAt!.toISOString(),
      })),
      programs: programs.map((r) => ({
        id: r.id,
        label: `${r.code} · ${r.name} (${r.department.code})`,
        since: r.archivedAt!.toISOString(),
      })),
      batches: batches.map((b) => ({
        id: b.id,
        label: `${b.program.code} ${b.label} ${b.section} · ${b._count.students} students`,
        since: b.archivedAt!.toISOString(),
      })),
    };
  }
}
