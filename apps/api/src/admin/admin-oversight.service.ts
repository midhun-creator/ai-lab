import { Injectable } from '@nestjs/common';
import {
  type AdminAccess,
  type AdminExport,
  type AdminInstitution,
  type AdminOverview,
  type AuditPage,
  type AuditQuerySchema,
  type InstitutionProfileSchema,
  type InstitutionSettings,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  SECTION_SCHEMAS,
  type SettingsSection,
} from '@ailab/contracts';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import { env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PolicyService } from '../iam/policy.service.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  type AdminScope,
  adminScope,
  dateOnly,
  deptRef,
  personRef,
  toAuditItems,
  toCsv,
  userScopeWhere,
} from './admin-common.js';
import { AdminSystemService } from './admin-system.service.js';

type Out<T extends z.ZodType> = z.output<T>;

const CATEGORY_PREFIXES: Record<string, string[]> = {
  auth: ['auth.'],
  role: ['user.role.'],
  user: ['user.', 'student.'],
  structure: ['department.', 'academic_year.', 'semester.', 'program.', 'batch.'],
  course: ['course.', 'class.', 'activity.', 'resource.', 'module.', 'section.'],
  grading: [
    'submission.',
    'labwork.',
    'lab.',
    'marks.',
    'grade.',
    'exam.',
    'review.',
    'assignment.',
  ],
  settings: ['institution.', 'system.'],
  integrity: ['integrity.'],
};

/**
 * Admin home, the audit log, access rules and institution settings. Read-mostly:
 * the only writes are settings, each audited with what it was and what it became.
 */
@Injectable()
export class AdminOversightService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly policy: PolicyService,
    private readonly settings: SettingsService,
    private readonly system: AdminSystemService,
  ) {}

  /* ───────────── overview ───────────── */

  async overview(p: Principal): Promise<AdminOverview> {
    const s = adminScope(p);
    const users = userScopeWhere(s);
    const dIds = s.full ? undefined : { in: s.departmentIds };
    const since = new Date(Date.now() - 24 * 3600e3);
    const [
      departments,
      students,
      teachers,
      admins,
      courses,
      batches,
      suspended,
      activeToday,
      noBatch,
      noDept,
      noTeacher,
      noAdvisor,
      recent,
      semester,
      settings,
    ] = await Promise.all([
      this.prisma.department.findMany({
        where: { institutionId: s.institutionId, ...(dIds ? { id: dIds } : {}) },
        orderBy: { code: 'asc' },
      }),
      this.prisma.user.count({
        where: { AND: [users, { status: 'ACTIVE', studentProfile: { isNot: null } }] },
      }),
      this.prisma.user.count({
        where: {
          AND: [users, { status: 'ACTIVE', roleAssignments: { some: { role: 'TEACHER' } } }],
        },
      }),
      this.prisma.user.count({
        where: {
          AND: [
            users,
            {
              status: 'ACTIVE',
              roleAssignments: {
                some: { role: { in: ['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN'] } },
              },
            },
          ],
        },
      }),
      this.prisma.course.count({
        where: {
          institutionId: s.institutionId,
          status: { not: 'ARCHIVED' },
          ...(dIds ? { departmentId: dIds } : {}),
        },
      }),
      this.prisma.batch.count({
        where: {
          archivedAt: null,
          program: {
            department: { institutionId: s.institutionId },
            ...(dIds ? { departmentId: dIds } : {}),
          },
        },
      }),
      this.prisma.user.count({ where: { AND: [users, { status: 'SUSPENDED' }] } }),
      this.prisma.user.count({ where: { AND: [users, { lastLoginAt: { gte: since } }] } }),
      s.full
        ? this.prisma.user.count({
            where: {
              institutionId: s.institutionId,
              status: 'ACTIVE',
              studentProfile: { batchId: null },
            },
          })
        : 0,
      s.full
        ? this.prisma.user.count({
            where: {
              institutionId: s.institutionId,
              status: 'ACTIVE',
              staffProfile: { departmentId: null },
              roleAssignments: { some: { role: 'TEACHER' } },
            },
          })
        : 0,
      this.prisma.course.count({
        where: {
          institutionId: s.institutionId,
          status: { not: 'ARCHIVED' },
          staff: { none: { role: 'TEACHER' } },
          ...(dIds ? { departmentId: dIds } : {}),
        },
      }),
      this.prisma.batch.count({
        where: {
          archivedAt: null,
          advisorId: null,
          program: {
            department: { institutionId: s.institutionId },
            ...(dIds ? { departmentId: dIds } : {}),
          },
        },
      }),
      this.auditPage(p, { limit: 8 }),
      this.prisma.semester.findFirst({
        where: { academicYear: { institutionId: s.institutionId }, status: 'ACTIVE' },
        include: { academicYear: true },
        orderBy: { startsOn: 'desc' },
      }),
      this.settings.get(s.institutionId),
    ]);
    const counts = await this.departmentCounts(departments.map((d) => d.id));
    const attention = [
      {
        key: 'suspended',
        label: 'Suspended accounts',
        count: suspended,
        to: '/admin/people?status=SUSPENDED',
      },
      {
        key: 'no-batch',
        label: 'Students without a class',
        count: noBatch,
        to: '/admin/people?kind=STUDENT&unassigned=1',
      },
      {
        key: 'no-dept',
        label: 'Teachers without a department',
        count: noDept,
        to: '/admin/people?kind=TEACHER&unassigned=1',
      },
      {
        key: 'no-teacher',
        label: 'Courses without a teacher',
        count: noTeacher,
        to: '/admin/teaching?unstaffed=1',
      },
      {
        key: 'no-advisor',
        label: 'Classes without a class teacher',
        count: noAdvisor,
        to: '/admin/structure?tab=classes',
      },
    ].filter((a) => a.count > 0);
    let health: AdminOverview['health'] = null;
    if (this.policy.can(p, 'system.health.read')) {
      const h = await this.system.cachedHealth();
      health = {
        status: h.status,
        checks: h.checks.length,
        failing: h.checks.filter((c) => c.status === 'down').map((c) => c.label),
      };
    }
    return {
      scope: { institution: s.full, departments: departments.map(deptRef) },
      counts: {
        students,
        teachers,
        admins,
        departments: departments.filter((d) => !d.archivedAt).length,
        courses,
        batches,
        suspended,
        activeToday,
      },
      attention,
      departments: departments.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        active: !d.archivedAt,
        ...counts(d.id),
      })),
      health,
      recent: recent.items,
      currentSemester: semester
        ? {
            id: semester.id,
            label: semester.label,
            year: semester.academicYear.label,
            endsOn: dateOnly(semester.endsOn),
          }
        : null,
      maintenance: settings.maintenance.enabled,
    };
  }

  private async departmentCounts(ids: string[]) {
    const [students, teachers, courses] = await Promise.all([
      this.prisma.studentProfile.findMany({
        where: { batch: { program: { departmentId: { in: ids } } }, user: { status: 'ACTIVE' } },
        select: { batch: { select: { program: { select: { departmentId: true } } } } },
      }),
      this.prisma.staffProfile.groupBy({
        by: ['departmentId'],
        where: {
          departmentId: { in: ids },
          user: { status: 'ACTIVE', roleAssignments: { some: { role: 'TEACHER' } } },
        },
        _count: true,
      }),
      this.prisma.course.groupBy({
        by: ['departmentId'],
        where: { departmentId: { in: ids }, status: { not: 'ARCHIVED' } },
        _count: true,
      }),
    ]);
    return (id: string) => ({
      students: students.filter((x) => x.batch?.program.departmentId === id).length,
      teachers: teachers.find((x) => x.departmentId === id)?._count ?? 0,
      courses: courses.find((x) => x.departmentId === id)?._count ?? 0,
    });
  }

  /* ───────────── audit ───────────── */

  private async auditWhere(
    s: AdminScope,
    q: Partial<Out<typeof AuditQuerySchema>>,
  ): Promise<Prisma.AuditEventWhereInput> {
    const and: Prisma.AuditEventWhereInput[] = [{ institutionId: s.institutionId }];
    if (!s.full) {
      // Coordinators see what people in their departments did.
      const ids = await this.prisma.user.findMany({
        where: userScopeWhere(s),
        select: { id: true },
      });
      and.push({ actorId: { in: ids.map((u) => u.id) } });
    }
    if (q.actorId) and.push({ actorId: q.actorId });
    if (q.from) and.push({ at: { gte: new Date(`${q.from}T00:00:00.000Z`) } });
    if (q.to)
      and.push({ at: { lt: new Date(new Date(`${q.to}T00:00:00.000Z`).getTime() + 864e5) } });
    if (q.before) and.push({ at: { lt: new Date(q.before) } });
    if (q.category) {
      if (q.category === 'other') {
        const all = Object.values(CATEGORY_PREFIXES).flat();
        and.push({ NOT: { OR: all.map((x) => ({ action: { startsWith: x } })) } });
      } else if (q.category === 'user') {
        and.push({ OR: CATEGORY_PREFIXES.user!.map((x) => ({ action: { startsWith: x } })) });
        and.push({ NOT: { action: { startsWith: 'user.role.' } } });
      } else {
        and.push({
          OR: CATEGORY_PREFIXES[q.category]!.map((x) => ({ action: { startsWith: x } })),
        });
      }
    }
    if (q.q) {
      const people = await this.prisma.user.findMany({
        where: {
          institutionId: s.institutionId,
          OR: [
            { fullName: { contains: q.q, mode: 'insensitive' } },
            { username: { contains: q.q, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
        take: 200,
      });
      and.push({
        OR: [
          { actorId: { in: people.map((x) => x.id) } },
          { action: { contains: q.q, mode: 'insensitive' } },
          { entityType: { contains: q.q, mode: 'insensitive' } },
          { entityId: q.q },
          { ip: q.q },
        ],
      });
    }
    return { AND: and };
  }

  async auditPage(p: Principal, q: Partial<Out<typeof AuditQuerySchema>>): Promise<AuditPage> {
    const s = adminScope(p);
    if (!this.policy.canSomewhere(p, 'audit.read')) throw AppError.forbidden();
    const limit = q.limit ?? 50;
    const rows = await this.prisma.auditEvent.findMany({
      where: await this.auditWhere(s, q),
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const items = await toAuditItems(this.prisma, rows.slice(0, limit));
    return { items, next: rows.length > limit ? items.at(-1)!.at : null };
  }

  async auditExport(
    p: Principal,
    q: Out<typeof AuditQuerySchema>,
    meta: RequestMeta,
  ): Promise<AdminExport> {
    const s = adminScope(p);
    if (!this.policy.canSomewhere(p, 'audit.read')) throw AppError.forbidden();
    const rows = await this.prisma.auditEvent.findMany({
      where: await this.auditWhere(s, { ...q, before: undefined }),
      orderBy: { at: 'desc' },
      take: 10_000,
    });
    const items = await toAuditItems(this.prisma, rows);
    const csv = toCsv(
      [
        'Time (UTC)',
        'Action',
        'Actor',
        'Username',
        'Entity',
        'Entity ID',
        'IP',
        'Reason',
        'Before',
        'After',
      ],
      items.map((e) => [
        e.at,
        e.action,
        e.actor?.fullName ?? '',
        e.actor?.username ?? '',
        e.entityType,
        e.entityId ?? '',
        e.ip ?? '',
        e.reason ?? '',
        e.before ? JSON.stringify(e.before) : '',
        e.after ? JSON.stringify(e.after) : '',
      ]),
    );
    await this.audit.record({
      institutionId: s.institutionId,
      actorId: p.userId,
      action: 'audit.exported',
      entityType: 'audit',
      after: { rows: rows.length },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return { filename: `ailab-audit-${dateOnly(new Date())}.csv`, csv, rows: rows.length };
  }

  /* ───────────── access ───────────── */

  async access(p: Principal): Promise<AdminAccess> {
    const s = adminScope(p);
    const [admins, settings] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          AND: [
            userScopeWhere(s),
            {
              roleAssignments: {
                some: { role: { in: ['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN'] } },
              },
            },
          ],
        },
        include: { roleAssignments: true },
        orderBy: { fullName: 'asc' },
      }),
      this.settings.get(s.institutionId),
    ]);
    const deptIds = [
      ...new Set(
        admins.flatMap((a) =>
          a.roleAssignments.filter((r) => r.role === 'DEPARTMENT_ADMIN').map((r) => r.scopeId),
        ),
      ),
    ];
    const depts = await this.prisma.department.findMany({ where: { id: { in: deptIds } } });
    const roles = [
      'INSTITUTION_ADMIN',
      'DEPARTMENT_ADMIN',
      'COURSE_TEACHER',
      'COURSE_ASSISTANT',
      'COURSE_STUDENT',
    ] as const;
    return {
      admins: admins.map((a) => {
        const inst = a.roleAssignments.some((r) => r.role === 'INSTITUTION_ADMIN');
        return {
          ...personRef(a),
          email: a.email,
          status: a.status,
          scope: inst ? ('INSTITUTION' as const) : ('DEPARTMENT' as const),
          departments: a.roleAssignments
            .filter((r) => r.role === 'DEPARTMENT_ADMIN')
            .map((r) => depts.find((d) => d.id === r.scopeId))
            .filter((d): d is NonNullable<typeof d> => !!d)
            .map(deptRef),
          lastLoginAt: a.lastLoginAt?.toISOString() ?? null,
        };
      }),
      policy: settings.access,
      security: settings.security,
      matrix: PERMISSIONS.map((perm) => ({
        permission: perm,
        group: perm.split('.')[0]!,
        roles: Object.fromEntries(
          roles.map((r) => [
            r,
            (ROLE_PERMISSIONS as Record<string, readonly string[]>)[r]?.includes(perm) ?? false,
          ]),
        ),
      })),
      canEdit: this.policy.can(p, 'institution.manage'),
    };
  }

  /* ───────────── institution ───────────── */

  async institution(p: Principal): Promise<AdminInstitution> {
    const s = adminScope(p);
    const [inst, settings] = await Promise.all([
      this.prisma.institution.findUniqueOrThrow({ where: { id: s.institutionId } }),
      this.settings.get(s.institutionId),
    ]);
    const smtp = (() => {
      try {
        return new URL(env().SMTP_URL).hostname;
      } catch {
        return '';
      }
    })();
    return {
      id: inst.id,
      code: inst.code,
      name: inst.name,
      timezone: inst.timezone,
      settings: this.policy.can(p, 'integration.manage')
        ? settings
        : { ...settings, integrations: { aiGatewayUrl: '', executionGatewayUrl: '' } },
      environment: {
        aiGatewayFromEnv: !!env().AI_GATEWAY_URL,
        executionGatewayFromEnv: !!env().EXECUTION_GATEWAY_URL,
        mailFrom: env().MAIL_FROM,
        smtpHost: smtp,
      },
      canEdit: this.policy.can(p, 'institution.manage'),
    };
  }

  async saveProfile(p: Principal, b: Out<typeof InstitutionProfileSchema>, meta: RequestMeta) {
    const s = adminScope(p);
    if (!this.policy.can(p, 'institution.manage')) throw AppError.forbidden();
    try {
      new Intl.DateTimeFormat('en', { timeZone: b.timezone });
    } catch {
      throw AppError.validation([
        { path: 'timezone', code: 'invalid', message: 'Pick a time zone from the list.' },
      ]);
    }
    const before = await this.prisma.institution.findUniqueOrThrow({
      where: { id: s.institutionId },
    });
    const old = (await this.settings.get(s.institutionId)).profile;
    const { name, timezone, ...profile } = b;
    await this.prisma.$transaction(async (tx) => {
      await tx.institution.update({ where: { id: s.institutionId }, data: { name, timezone } });
      await this.settings.save(s.institutionId, 'profile', profile, tx);
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action: 'institution.profile.updated',
          entityType: 'institution',
          entityId: s.institutionId,
          before: { name: before.name, timezone: before.timezone, ...old },
          after: b,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    this.settings.invalidate(s.institutionId);
  }

  async saveSection(p: Principal, section: SettingsSection, raw: unknown, meta: RequestMeta) {
    const s = adminScope(p);
    const perm = section === 'integrations' ? 'integration.manage' : 'institution.manage';
    if (!this.policy.can(p, perm)) throw AppError.forbidden();
    const parsed = SECTION_SCHEMAS[section].safeParse(raw);
    if (!parsed.success)
      throw AppError.validation(
        parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          code: i.code,
          message: i.message,
        })),
      );
    const value = parsed.data as InstitutionSettings[typeof section];
    const extra = sectionProblems(section, value);
    if (extra.length) throw AppError.validation(extra);
    const before = (await this.settings.get(s.institutionId))[section];
    await this.prisma.$transaction(async (tx) => {
      await this.settings.save(s.institutionId, section, value, tx);
      await this.audit.record(
        {
          institutionId: s.institutionId,
          actorId: p.userId,
          action:
            section === 'maintenance'
              ? (value as { enabled: boolean }).enabled
                ? 'system.maintenance.on'
                : 'system.maintenance.off'
              : `institution.settings.${section}`,
          entityType: 'institution',
          entityId: s.institutionId,
          before: before as Prisma.InputJsonValue,
          after: value as Prisma.InputJsonValue,
          ip: meta.ip,
          traceId: meta.traceId,
        },
        tx,
      );
    });
    this.settings.invalidate(s.institutionId);
    return this.institution(p);
  }
}

function sectionProblems(section: SettingsSection, v: unknown) {
  const out: { path: string; code: string; message: string }[] = [];
  if (section === 'academic') {
    const a = v as InstitutionSettings['academic'];
    if (a.maxLatePenaltyPct < a.latePenaltyPerDayPct)
      out.push({
        path: 'maxLatePenaltyPct',
        code: 'range',
        message: 'The cap must be at least the daily penalty.',
      });
  }
  return out;
}
