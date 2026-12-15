import { Global, Injectable, Module } from '@nestjs/common';
import {
  DEFAULT_SETTINGS,
  ErrorCode,
  type InstitutionSettings,
  SECTION_SCHEMAS,
  type SettingsSection,
} from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import { env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

const CACHE_MS = 10_000;

type StudentFeature = keyof InstitutionSettings['access']['student'];
type TeacherFeature = keyof InstitutionSettings['access']['teacher'];

const STUDENT_OFF: Record<StudentFeature, string> = {
  aiTutor: 'The AI tutor is switched off by your institution.',
  directMessages: 'Direct messages are switched off by your institution.',
  questionPapers: 'Question papers are switched off by your institution.',
  codeExecution: 'Running code is switched off by your institution.',
};
const TEACHER_OFF: Record<TeacherFeature, string> = {
  createCourses: 'Creating classes is reserved for administrators at your institution.',
  runIntegrity: 'Similarity checks are switched off by your institution.',
  createExams: 'Creating exams is switched off by your institution.',
};

/**
 * Institution-wide settings (admin → Institution and System). Stored as JSON on the
 * institution; every section is validated on read and falls back to its default, so a
 * missing or older section never breaks the app. Other modules call this to enforce
 * what the admin configured: access switches, password policy, sign-in length,
 * maintenance and gateway addresses.
 */
@Injectable()
export class SettingsService {
  private readonly cache = new Map<string, { at: number; value: InstitutionSettings }>();

  constructor(private readonly prisma: PrismaService) {}

  static merge(raw: unknown): InstitutionSettings {
    const stored = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const out = structuredClone(DEFAULT_SETTINGS);
    // Before the admin console the threshold sat at the top level; keep honouring it.
    if (
      typeof stored.attendanceThreshold === 'number' &&
      !(stored.academic as { attendanceThreshold?: unknown } | undefined)?.attendanceThreshold
    )
      stored.academic = {
        ...(stored.academic as object),
        attendanceThreshold: stored.attendanceThreshold,
      };
    const sections = Object.keys(SECTION_SCHEMAS) as SettingsSection[];
    for (const key of sections) {
      const merged = deepMerge(DEFAULT_SETTINGS[key], stored[key]);
      const parsed = SECTION_SCHEMAS[key].safeParse(merged);
      if (parsed.success) (out as Record<string, unknown>)[key] = parsed.data;
    }
    const profile = deepMerge(DEFAULT_SETTINGS.profile, stored.profile);
    out.profile = { ...DEFAULT_SETTINGS.profile, ...pickStrings(profile) };
    return out;
  }

  async get(institutionId: string): Promise<InstitutionSettings> {
    const hit = this.cache.get(institutionId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const inst = await this.prisma.institution.findUnique({
      where: { id: institutionId },
      select: { settings: true },
    });
    const value = SettingsService.merge(inst?.settings);
    this.cache.set(institutionId, { at: Date.now(), value });
    return value;
  }

  /** Replaces one section and returns the whole settings object. */
  async save<K extends keyof InstitutionSettings>(
    institutionId: string,
    key: K,
    value: InstitutionSettings[K],
    tx?: Prisma.TransactionClient,
  ): Promise<InstitutionSettings> {
    const db = tx ?? this.prisma;
    const inst = await db.institution.findUniqueOrThrow({
      where: { id: institutionId },
      select: { settings: true },
    });
    const current = (
      inst.settings && typeof inst.settings === 'object' ? inst.settings : {}
    ) as Record<string, unknown>;
    const next = { ...current, [key]: value };
    await db.institution.update({
      where: { id: institutionId },
      data: { settings: next as Prisma.InputJsonValue },
    });
    this.cache.delete(institutionId);
    return SettingsService.merge(next);
  }

  private readonly owners = new Map<string, string>();

  /** The institution a user belongs to (never changes, so cached). */
  async institutionOf(userId: string): Promise<string> {
    let id = this.owners.get(userId);
    if (!id) {
      const u = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { institutionId: true },
      });
      id = u.institutionId;
      if (this.owners.size > 5000) this.owners.clear();
      this.owners.set(userId, id);
    }
    return id;
  }

  invalidate(institutionId: string) {
    this.cache.delete(institutionId);
  }

  async assertStudentFeature(institutionId: string, feature: StudentFeature) {
    const s = await this.get(institutionId);
    if (!s.access.student[feature]) throw AppError.forbidden(STUDENT_OFF[feature]);
  }

  async assertTeacherFeature(institutionId: string, feature: TeacherFeature) {
    const s = await this.get(institutionId);
    if (!s.access.teacher[feature]) throw AppError.forbidden(TEACHER_OFF[feature]);
  }

  /** Checks a new password against the institution's policy (422 on `path`). */
  async assertPassword(institutionId: string, password: string, path = 'newPassword') {
    const problem = passwordProblem((await this.get(institutionId)).security, password);
    if (problem) throw AppError.validation([{ path, code: 'policy', message: problem }]);
  }

  async refreshTtlMs(institutionId: string) {
    return (await this.get(institutionId)).security.sessionDays * 24 * 60 * 60 * 1000;
  }

  async aiGatewayUrl(institutionId: string) {
    return (await this.get(institutionId)).integrations.aiGatewayUrl || env().AI_GATEWAY_URL || '';
  }

  async executionGatewayUrl(institutionId: string) {
    return (
      (await this.get(institutionId)).integrations.executionGatewayUrl ||
      env().EXECUTION_GATEWAY_URL ||
      ''
    );
  }

  /** Blocks everyone but administrators while maintenance is on. */
  async assertNotMaintenance(institutionId: string, isAdmin: boolean) {
    if (isAdmin) return;
    const m = (await this.get(institutionId)).maintenance;
    if (m.enabled) {
      throw new AppError(
        ErrorCode.SERVICE_UNAVAILABLE,
        m.message || 'AI LAB is down for maintenance. Please try again later.',
      );
    }
  }
}

export function passwordProblem(
  policy: InstitutionSettings['security'],
  password: string,
): string | null {
  if (password.length < policy.passwordMinLength)
    return `Use at least ${policy.passwordMinLength} characters.`;
  if (policy.passwordRequireNumber && !/\d/.test(password)) return 'Include at least one number.';
  if (policy.passwordRequireMixedCase && !(/[a-z]/.test(password) && /[A-Z]/.test(password)))
    return 'Use both upper-case and lower-case letters.';
  return null;
}

function deepMerge(base: unknown, over: unknown): unknown {
  if (over === undefined || over === null) return base;
  if (
    typeof base === 'object' &&
    base !== null &&
    !Array.isArray(base) &&
    typeof over === 'object' &&
    !Array.isArray(over)
  ) {
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
      out[k] = deepMerge((base as Record<string, unknown>)[k], v);
    }
    return out;
  }
  return over;
}

function pickStrings(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) if (typeof x === 'string') out[k] = x.slice(0, 300);
  return out;
}

@Global()
@Module({ providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
