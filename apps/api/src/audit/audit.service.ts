import { Injectable } from '@nestjs/common';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

export interface AuditEntry {
  institutionId?: string | null;
  actorId?: string | null;
  /** Dotted verb, e.g. `auth.login`, `user.role.assigned`, `labwork.verified`. */
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  reason?: string | null;
  ip?: string | null;
  traceId?: string | null;
}

/** Append-only audit trail. Pass `tx` to record inside the caller's transaction. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: Tx) {
    const db = tx ?? this.prisma;
    await db.auditEvent.create({
      data: {
        institutionId: entry.institutionId ?? null,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: entry.before,
        after: entry.after,
        reason: entry.reason ?? null,
        ip: entry.ip ?? null,
        traceId: entry.traceId ?? null,
      },
    });
  }
}
