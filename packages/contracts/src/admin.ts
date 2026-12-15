import { z } from 'zod';
import type { CourseRef } from './learning.js';
import { PASSWORD_MIN, type UserStatus } from './auth.js';

/**
 * The admin console (docs/admin.md). Institution admins see everything; department admins
 * (coordinators) get the same screens limited to their departments. Admins run the college:
 * they never grade, submit, release marks, use the AI tutor or read private conversations.
 */

/* ───────────────────────── Institution settings ───────────────────────── */

const trimmed = (max: number) => z.string().trim().max(max);

export const InstitutionProfileSchema = z.object({
  name: z.string().trim().min(2, 'Enter the institution name.').max(160),
  shortName: trimmed(40).default(''),
  timezone: z.string().trim().min(1).max(64),
  address: trimmed(300).default(''),
  city: trimmed(80).default(''),
  state: trimmed(80).default(''),
  postalCode: trimmed(16).default(''),
  phone: trimmed(40).default(''),
  email: z.union([z.literal(''), z.email('Enter a valid email address.')]).default(''),
  website: trimmed(200).default(''),
  head: trimmed(120).default(''),
});

/** Applied across every course: attendance flags, and the late rule and attempts of new assignments. */
export const AcademicPolicySchema = z.object({
  /** Below this attendance a student is flagged (student Today, teacher roster). */
  attendanceThreshold: z.number().int().min(0).max(100),
  /** Late rule given to new assignments. */
  latePenaltyPerDayPct: z.number().int().min(0).max(100),
  maxLatePenaltyPct: z.number().int().min(0).max(100),
  /** Attempts a new assignment allows when the teacher doesn't say. */
  defaultMaxAttempts: z.number().int().min(1).max(5),
});

/** What new courses and experiments start with when nobody chooses. */
export const InstitutionDefaultsSchema = z.object({
  courseTint: z.enum(['sage', 'lavender', 'blue', 'sand', 'clay']),
  assessment: z.enum(['THEORY', 'PRACTICAL']),
  experimentLanguage: z.enum(['python', 'c', 'cpp', 'java', 'javascript']),
});

/** What teachers and students may use. Enforced by the API, not only hidden in the app. */
export const AccessPolicySchema = z.object({
  student: z.object({
    aiTutor: z.boolean(),
    directMessages: z.boolean(),
    questionPapers: z.boolean(),
    codeExecution: z.boolean(),
  }),
  teacher: z.object({
    createCourses: z.boolean(),
    runIntegrity: z.boolean(),
    createExams: z.boolean(),
  }),
});

export const SecurityPolicySchema = z.object({
  passwordMinLength: z.number().int().min(PASSWORD_MIN).max(64),
  passwordRequireNumber: z.boolean(),
  passwordRequireMixedCase: z.boolean(),
  /** How long a sign-in lasts without being used (refresh token lifetime). */
  sessionDays: z.number().int().min(1).max(90),
});

export const MaintenanceSchema = z.object({
  enabled: z.boolean(),
  message: trimmed(300),
});

export const RetentionSchema = z.object({
  /** Ended or expired sign-ins are deleted after this many days. */
  sessionsDays: z.number().int().min(7).max(3650),
  /** Read notifications are deleted after this many days. */
  notificationsDays: z.number().int().min(7).max(3650),
  /** Server errors in the monitor are deleted after this many days. */
  errorsDays: z.number().int().min(1).max(365),
});

export const EmailSettingsSchema = z.object({
  fromName: trimmed(80),
  replyTo: z.union([z.literal(''), z.email('Enter a valid email address.')]),
});

export const IntegrationSettingsSchema = z.object({
  /** Overrides AI_GATEWAY_URL when set. */
  aiGatewayUrl: z.union([z.literal(''), z.url('Enter a full URL, e.g. http://10.0.0.5:8080.')]),
  /** Overrides EXECUTION_GATEWAY_URL when set. */
  executionGatewayUrl: z.union([
    z.literal(''),
    z.url('Enter a full URL, e.g. http://10.0.0.6:2358.'),
  ]),
});

export const InstitutionSettingsSchema = z.object({
  profile: InstitutionProfileSchema.omit({ name: true, timezone: true }),
  academic: AcademicPolicySchema,
  defaults: InstitutionDefaultsSchema,
  access: AccessPolicySchema,
  security: SecurityPolicySchema,
  maintenance: MaintenanceSchema,
  retention: RetentionSchema,
  email: EmailSettingsSchema,
  integrations: IntegrationSettingsSchema,
});
export type InstitutionSettings = z.infer<typeof InstitutionSettingsSchema>;

export const DEFAULT_SETTINGS: InstitutionSettings = {
  profile: {
    shortName: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    phone: '',
    email: '',
    website: '',
    head: '',
  },
  academic: {
    attendanceThreshold: 75,
    latePenaltyPerDayPct: 10,
    maxLatePenaltyPct: 50,
    defaultMaxAttempts: 1,
  },
  defaults: {
    courseTint: 'sage',
    assessment: 'THEORY',
    experimentLanguage: 'python',
  },
  access: {
    student: { aiTutor: true, directMessages: true, questionPapers: true, codeExecution: true },
    teacher: { createCourses: true, runIntegrity: true, createExams: true },
  },
  security: {
    passwordMinLength: PASSWORD_MIN,
    passwordRequireNumber: false,
    passwordRequireMixedCase: false,
    sessionDays: 14,
  },
  maintenance: { enabled: false, message: '' },
  retention: { sessionsDays: 90, notificationsDays: 180, errorsDays: 30 },
  email: { fromName: 'AI LAB', replyTo: '' },
  integrations: { aiGatewayUrl: '', executionGatewayUrl: '' },
};

/** Each section is saved on its own (PUT /admin/institution/:section). */
export const SETTINGS_SECTIONS = [
  'academic',
  'defaults',
  'access',
  'security',
  'maintenance',
  'retention',
  'email',
  'integrations',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const SECTION_SCHEMAS = {
  academic: AcademicPolicySchema,
  defaults: InstitutionDefaultsSchema,
  access: AccessPolicySchema,
  security: SecurityPolicySchema,
  maintenance: MaintenanceSchema,
  retention: RetentionSchema,
  email: EmailSettingsSchema,
  integrations: IntegrationSettingsSchema,
} satisfies Record<SettingsSection, z.ZodType>;

export interface AdminInstitution {
  id: string;
  code: string;
  name: string;
  timezone: string;
  settings: InstitutionSettings;
  /** Read-only facts from the server environment (never secrets). */
  environment: {
    aiGatewayFromEnv: boolean;
    executionGatewayFromEnv: boolean;
    mailFrom: string;
    smtpHost: string;
  };
  canEdit: boolean;
}

/* ───────────────────────── Scope and overview ───────────────────────── */

export interface AdminDepartmentRef {
  id: string;
  code: string;
  name: string;
}

export interface AdminScope {
  /** Institution admin: everything. */
  institution: boolean;
  /** Departments a department admin coordinates (all departments for an institution admin). */
  departments: AdminDepartmentRef[];
}

export interface AdminOverview {
  scope: AdminScope;
  counts: {
    students: number;
    teachers: number;
    admins: number;
    departments: number;
    courses: number;
    batches: number;
    suspended: number;
    activeToday: number;
  };
  /** Things that need an admin. Each carries a link target. */
  attention: { key: string; label: string; count: number; to: string }[];
  departments: {
    id: string;
    code: string;
    name: string;
    active: boolean;
    students: number;
    teachers: number;
    courses: number;
  }[];
  health: { status: 'ok' | 'degraded' | 'down'; checks: number; failing: string[] } | null;
  recent: AuditItem[];
  currentSemester: { id: string; label: string; year: string; endsOn: string } | null;
  maintenance: boolean;
}

/* ───────────────────────── Departments ───────────────────────── */

const CODE = z
  .string()
  .trim()
  .toUpperCase()
  .min(2, 'Use 2–10 letters or digits.')
  .max(10, 'Use 2–10 letters or digits.')
  .regex(/^[A-Z0-9-]+$/, 'Letters, digits and dashes only.');

export const DepartmentSchema = z.object({
  name: z.string().trim().min(2, 'Enter the department name.').max(120),
  code: CODE,
  description: trimmed(600).default(''),
  email: z.union([z.literal(''), z.email('Enter a valid email address.')]).default(''),
  phone: trimmed(40).default(''),
});
export type DepartmentRequest = z.input<typeof DepartmentSchema>;

export const SetActiveSchema = z.object({ active: z.boolean() });

export interface AdminDepartmentItem {
  id: string;
  code: string;
  name: string;
  description: string;
  active: boolean;
  programs: number;
  students: number;
  teachers: number;
  courses: number;
  coordinators: AdminPersonRef[];
}

export interface AdminDepartmentDetail extends AdminDepartmentItem {
  email: string;
  phone: string;
  stats: {
    batches: number;
    activeCourses: number;
    attendancePct: number | null;
    verifiedLab: number;
    submissions: number;
  };
  programList: AdminProgram[];
  teachersList: AdminUserRow[];
  studentsList: AdminUserRow[];
  coursesList: AdminCourseRow[];
  canEdit: boolean;
  /** Adding or removing an HOD / Coordinator is role assignment: Main Admin only. */
  canManageCoordinators: boolean;
}

export const CoordinatorSchema = z.object({ userId: z.uuid() });

/* ───────────────────────── Academic structure ───────────────────────── */

const ISO_DATE = z.iso.date('Use a date like 2026-06-01.');
const PERIOD_STATUS = z.enum(['PLANNED', 'ACTIVE', 'CLOSED', 'ARCHIVED']);
export type PeriodStatus = z.infer<typeof PERIOD_STATUS>;

const endsAfterStart = {
  path: ['endsOn'],
  message: 'The end date must be after the start date.',
};

export const AcademicYearSchema = z
  .object({
    label: z.string().trim().min(4, 'e.g. 2026-27').max(20),
    status: PERIOD_STATUS.default('PLANNED'),
    startsOn: ISO_DATE,
    endsOn: ISO_DATE,
  })
  .refine((v) => v.endsOn > v.startsOn, endsAfterStart);
export type AcademicYearRequest = z.input<typeof AcademicYearSchema>;

export const SemesterSchema = z
  .object({
    academicYearId: z.uuid(),
    number: z.number().int().min(1).max(12),
    label: z.string().trim().min(2).max(40),
    status: PERIOD_STATUS.default('PLANNED'),
    startsOn: ISO_DATE,
    endsOn: ISO_DATE,
  })
  .refine((v) => v.endsOn > v.startsOn, endsAfterStart);
export type SemesterRequest = z.input<typeof SemesterSchema>;

export const ProgramSchema = z.object({
  departmentId: z.uuid(),
  name: z.string().trim().min(2, 'Enter the program name.').max(160),
  code: CODE,
  level: z.enum(['CERTIFICATE', 'DIPLOMA', 'UNDERGRADUATE', 'POSTGRADUATE']),
  durationSemesters: z.number().int().min(1).max(12),
  totalCredits: z.number().int().min(0).max(400).nullable().default(null),
  description: trimmed(600).default(''),
});
export type ProgramRequest = z.input<typeof ProgramSchema>;

export const BatchSchema = z.object({
  programId: z.uuid(),
  label: z.string().trim().min(2, 'e.g. 2024-27').max(40),
  section: z
    .string()
    .trim()
    .toUpperCase()
    .min(1)
    .max(8)
    .regex(/^[A-Z0-9]+$/, 'Letters or digits, e.g. A.'),
  currentSemester: z.number().int().min(1).max(12),
  admissionYear: z.number().int().min(1990).max(2100).nullable().default(null),
  capacity: z.number().int().min(1).max(500).nullable().default(null),
  advisorId: z.uuid().nullable().default(null),
});
export type BatchRequest = z.input<typeof BatchSchema>;

export const PromoteBatchSchema = z.object({
  /** Archive the batch instead when it has finished its program's last semester. */
  graduate: z.boolean().default(false),
});

export const ArchivePeriodSchema = z.object({ archive: z.boolean() });

export interface AdminSemester {
  id: string;
  number: number;
  label: string;
  startsOn: string;
  endsOn: string;
  status: PeriodStatus;
  courses: number;
}
export interface AdminYear {
  id: string;
  label: string;
  startsOn: string;
  endsOn: string;
  status: PeriodStatus;
  semesters: AdminSemester[];
}
export interface AdminProgram {
  id: string;
  departmentId: string;
  department: string;
  name: string;
  code: string;
  level: 'CERTIFICATE' | 'DIPLOMA' | 'UNDERGRADUATE' | 'POSTGRADUATE';
  durationSemesters: number;
  totalCredits: number | null;
  description: string;
  active: boolean;
  batches: number;
  students: number;
}
export interface AdminBatch {
  id: string;
  programId: string;
  program: string;
  programCode: string;
  departmentId: string;
  label: string;
  section: string;
  currentSemester: number;
  durationSemesters: number;
  admissionYear: number | null;
  capacity: number | null;
  advisor: AdminPersonRef | null;
  students: number;
  active: boolean;
}
export interface AdminStructure {
  years: AdminYear[];
  programs: AdminProgram[];
  batches: AdminBatch[];
  departments: AdminDepartmentRef[];
  canEditCalendar: boolean;
}

/* ───────────────────────── People ───────────────────────── */

export type AdminUserKind = 'STUDENT' | 'TEACHER' | 'ADMIN';

export interface AdminPersonRef {
  id: string;
  fullName: string;
  username: string;
}

export interface AdminUserRow extends AdminPersonRef {
  email: string;
  status: UserStatus;
  kind: AdminUserKind;
  /** Registration number (students) or employee ID (staff). */
  number: string | null;
  department: AdminDepartmentRef | null;
  batch: { id: string; label: string; section: string; program: string; semester: number } | null;
  roles: string[];
  lastLoginAt: string | null;
  courses: number;
}

export interface AdminUserPage {
  rows: AdminUserRow[];
  total: number;
  page: number;
  pageSize: number;
}

export const UserListQuerySchema = z.object({
  kind: z.enum(['STUDENT', 'TEACHER', 'ADMIN']).optional(),
  status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']).optional(),
  departmentId: z.uuid().optional(),
  batchId: z.uuid().optional(),
  /** Students without a class, or teachers without a department. */
  unassigned: z.enum(['1']).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
});
export type UserListQuery = z.input<typeof UserListQuerySchema>;

const USERNAME = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters.')
  .max(40)
  .regex(/^[a-z0-9._-]+$/, 'Letters, digits, dots, dashes and underscores only.');
const NAME = z.string().trim().min(2, 'Enter the full name.').max(120);
const EMAIL = z.email('Enter a valid email address.').trim().toLowerCase();
const PHONE = trimmed(40).default('');

export const CreateUserSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('STUDENT'),
    fullName: NAME,
    username: USERNAME,
    email: EMAIL,
    phone: PHONE,
    registrationNo: z.string().trim().min(2, 'Enter the registration number.').max(40),
    batchId: z.uuid().nullable().default(null),
    /** Optional: without it the student sets a password through "Forgot password". */
    password: z.string().max(128).optional(),
  }),
  z.object({
    kind: z.literal('TEACHER'),
    fullName: NAME,
    username: USERNAME,
    email: EMAIL,
    phone: PHONE,
    employeeNo: z.string().trim().min(1, 'Enter the employee ID.').max(40),
    departmentId: z.uuid().nullable().default(null),
    designation: trimmed(80).default(''),
    password: z.string().max(128).optional(),
  }),
  z.object({
    kind: z.literal('ADMIN'),
    fullName: NAME,
    username: USERNAME,
    email: EMAIL,
    phone: PHONE,
    employeeNo: z.string().trim().min(1, 'Enter the employee ID.').max(40),
    departmentId: z.uuid().nullable().default(null),
    designation: trimmed(80).default(''),
    /** INSTITUTION: full admin. DEPARTMENT: coordinator of `departmentId`. */
    adminScope: z.enum(['INSTITUTION', 'DEPARTMENT']),
    password: z.string().max(128).optional(),
  }),
]);
export type CreateUserRequest = z.input<typeof CreateUserSchema>;

export const UpdateUserSchema = z.object({
  fullName: NAME.optional(),
  email: EMAIL.optional(),
  username: USERNAME.optional(),
  phone: trimmed(40).optional(),
  registrationNo: z.string().trim().min(2).max(40).optional(),
  employeeNo: z.string().trim().min(1).max(40).optional(),
  departmentId: z.uuid().nullable().optional(),
  designation: trimmed(80).optional(),
});
export type UpdateUserRequest = z.input<typeof UpdateUserSchema>;

export const SetUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'ARCHIVED']),
  reason: trimmed(300).default(''),
});
export type SetUserStatusRequest = z.input<typeof SetUserStatusSchema>;

export const TransferSchema = z.object({
  batchId: z.uuid(),
  reason: z.string().trim().min(3, 'Say why the student is moving.').max(300),
});
export type TransferRequest = z.input<typeof TransferSchema>;

export const AssignRoleSchema = z.object({
  role: z.enum(['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER', 'STUDENT']),
  departmentId: z.uuid().nullable().default(null),
});
export type AssignRoleRequest = z.input<typeof AssignRoleSchema>;

export interface AdminRoleAssignment {
  id: string;
  role: 'INSTITUTION_ADMIN' | 'DEPARTMENT_ADMIN' | 'TEACHER' | 'STUDENT';
  scope: 'INSTITUTION' | 'DEPARTMENT';
  department: AdminDepartmentRef | null;
  grantedBy: string | null;
  createdAt: string;
}

export interface AdminSessionView {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  active: boolean;
}

export interface AdminEnrolment {
  courseId: string;
  course: CourseRef;
  semester: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'COMPLETED' | 'WITHDRAWN';
  enrolledAt: string;
  attendancePct: number | null;
  submitted: number;
  assignments: number;
  verifiedLab: number;
  experiments: number;
}

export interface AdminTeachingRow {
  courseId: string;
  course: CourseRef;
  semester: string;
  role: 'TEACHER' | 'ASSISTANT';
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  students: number;
  sessionsTaken: number;
  toReview: number;
}

export interface AdminUserDetail extends AdminUserRow {
  phone: string;
  designation: string | null;
  createdAt: string;
  previousLoginAt: string | null;
  roleAssignments: AdminRoleAssignment[];
  sessions: AdminSessionView[];
  enrolments: AdminEnrolment[];
  teaching: AdminTeachingRow[];
  transfers: {
    id: string;
    from: string | null;
    to: string;
    reason: string;
    by: string;
    at: string;
  }[];
  activity: AuditItem[];
  /** What the caller may do to this account. */
  can: { edit: boolean; status: boolean; roles: boolean; transfer: boolean; signOut: boolean };
  isSelf: boolean;
}

/* Bulk import: the browser parses the CSV; the server validates every row, then creates all or none. */

export const ImportRowSchema = z.object({
  fullName: z.string(),
  username: z.string(),
  email: z.string(),
  phone: z.string().optional(),
  number: z.string(),
  /** Batch as "PROGRAMCODE/LABEL/SECTION", e.g. DCHE/2024-27/A (students). */
  batch: z.string().optional(),
  /** Department code (teachers). */
  department: z.string().optional(),
  designation: z.string().optional(),
});
export const ImportSchema = z.object({
  kind: z.enum(['STUDENT', 'TEACHER']),
  rows: z
    .array(ImportRowSchema)
    .min(1, 'The file has no rows.')
    .max(2000, 'Import at most 2,000 rows at a time.'),
  dryRun: z.boolean().default(true),
});
export type ImportRequest = z.input<typeof ImportSchema>;
export interface ImportResult {
  dryRun: boolean;
  total: number;
  valid: number;
  created: number;
  errors: { row: number; field: string; message: string }[];
}

export interface AdminExport {
  filename: string;
  csv: string;
  rows: number;
}

/* ───────────────────────── Courses and teaching ───────────────────────── */

export interface AdminCourseRow extends CourseRef {
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  department: AdminDepartmentRef;
  semester: string;
  semesterId: string;
  teachers: AdminPersonRef[];
  assistants: AdminPersonRef[];
  students: number;
}

export interface AdminCourseDetail extends AdminCourseRow {
  enrolments: {
    student: AdminPersonRef & { registrationNo: string | null; batch: string | null };
    status: 'ACTIVE' | 'SUSPENDED' | 'COMPLETED' | 'WITHDRAWN';
    enrolledAt: string;
  }[];
  batches: { id: string; label: string }[];
  /** Publish, archive and staff the course: Main Admin only. */
  canManage: boolean;
  /** Enrol and change enrolments: HOD (own department) and Main Admin. */
  canEnrol: boolean;
}

export const CourseStaffSchema = z.object({
  userId: z.uuid(),
  role: z.enum(['TEACHER', 'ASSISTANT']),
});
export const ReassignSchema = z.object({
  fromUserId: z.uuid(),
  toUserId: z.uuid(),
});
export const AdminEnrolSchema = z.object({
  studentIds: z.array(z.uuid()).max(500).default([]),
  batchId: z.uuid().nullable().default(null),
});
export type AdminEnrolRequest = z.input<typeof AdminEnrolSchema>;

export interface TeacherWorkloadRow {
  teacher: AdminPersonRef & { employeeNo: string | null; status: UserStatus };
  department: AdminDepartmentRef | null;
  courses: number;
  assisting: number;
  students: number;
  /** Class sessions scheduled in the next 7 days. */
  sessionsWeek: number;
  /** Sessions held in the last 30 days with attendance taken. */
  sessionsTaken30: number;
  /** Submissions and lab code waiting for this teacher. */
  toReview: number;
  lastLoginAt: string | null;
  /** Audited actions in the last 30 days. */
  actions30: number;
}

/* ───────────────────────── Access ───────────────────────── */

export interface AdminAccess {
  admins: (AdminPersonRef & {
    email: string;
    status: UserStatus;
    scope: 'INSTITUTION' | 'DEPARTMENT';
    departments: AdminDepartmentRef[];
    lastLoginAt: string | null;
  })[];
  policy: InstitutionSettings['access'];
  security: InstitutionSettings['security'];
  /** The built-in role matrix, for reference. */
  matrix: { permission: string; group: string; roles: Record<string, boolean> }[];
  canEdit: boolean;
}

/* ───────────────────────── Audit ───────────────────────── */

export interface AuditItem {
  id: string;
  at: string;
  action: string;
  actor: AdminPersonRef | null;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
}

export const AuditQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  actorId: z.uuid().optional(),
  category: z
    .enum([
      'auth',
      'user',
      'role',
      'structure',
      'course',
      'grading',
      'settings',
      'integrity',
      'other',
    ])
    .optional(),
  from: ISO_DATE.optional(),
  to: ISO_DATE.optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(10).max(200).default(50),
});
export type AuditQuery = z.input<typeof AuditQuerySchema>;
export interface AuditPage {
  items: AuditItem[];
  /** Pass as `before` for the next page. */
  next: string | null;
}

/* ───────────────────────── System ───────────────────────── */

export interface HealthCheck {
  key: 'database' | 'storage' | 'mail' | 'redis' | 'ai' | 'execution';
  label: string;
  status: 'ok' | 'down' | 'not_configured';
  latencyMs: number | null;
  detail: string;
}

export interface SystemHealth {
  status: 'ok' | 'degraded' | 'down';
  checkedAt: string;
  checks: HealthCheck[];
  runtime: {
    node: string;
    uptimeSec: number;
    memoryMb: number;
    environment: string;
    latestMigration: string | null;
  };
  database: { sizeMb: number; tables: { name: string; rows: number }[] };
  errors24h: number;
}

export interface StorageInfo {
  bucket: string;
  endpoint: string;
  forcePathStyle: boolean;
  reachable: boolean;
  files: number;
  totalMb: number;
  byPurpose: { purpose: string; files: number; mb: number }[];
}

export interface BackupItem {
  name: string;
  createdAt: string | null;
  latestMigration: string | null;
  files: { name: string; bytes: number }[];
  /** null until verified. */
  verified: boolean | null;
}
export interface BackupList {
  directory: string;
  available: boolean;
  backups: BackupItem[];
}
export interface BackupVerify {
  name: string;
  ok: boolean;
  files: { name: string; ok: boolean; detail: string }[];
}

export interface SystemErrorItem {
  id: string;
  at: string;
  method: string;
  path: string;
  status: number;
  message: string;
  traceId: string | null;
}

export interface CleanupResult {
  sessions: number;
  notifications: number;
  errors: number;
}

export const TestIntegrationSchema = z.object({ kind: z.enum(['ai', 'execution']) });

export interface AdminRecovery {
  users: (AdminPersonRef & { status: UserStatus; since: string })[];
  departments: { id: string; label: string; since: string }[];
  programs: { id: string; label: string; since: string }[];
  batches: { id: string; label: string; since: string }[];
}

/* ───────────────────────── Access flags for every user ───────────────────────── */

/** Sent with /me so the app hides what the institution switched off. */
export type AccessFlags = InstitutionSettings['access'];
