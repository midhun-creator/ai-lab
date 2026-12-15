import { z } from 'zod';
import { Id, IsoDateTime } from './common.js';
import { PERMISSIONS, ScopeType, SystemRole } from './permissions.js';

export const UserStatus = {
  INVITED: 'INVITED',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  ARCHIVED: 'ARCHIVED',
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export const PASSWORD_MIN = 10;
export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(128)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Use letters and at least one number.');

export const LoginRequestSchema = z.object({
  identifier: z
    .string({ error: 'Enter your username or email.' })
    .trim()
    .min(1, 'Enter your username or email.')
    .max(254),
  password: z.string({ error: 'Enter your password.' }).min(1, 'Enter your password.').max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RoleAssignmentSchema = z.object({
  role: z.enum(Object.values(SystemRole) as [SystemRole, ...SystemRole[]]),
  scopeType: z.enum(Object.values(ScopeType) as [ScopeType, ...ScopeType[]]),
  scopeId: Id,
});
export type RoleAssignment = z.infer<typeof RoleAssignmentSchema>;

export const UserSummarySchema = z.object({
  id: Id,
  username: z.string(),
  email: z.email(),
  fullName: z.string(),
  avatarUrl: z.string().nullable(),
  status: z.enum(Object.values(UserStatus) as [UserStatus, ...UserStatus[]]),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;

export const InstitutionSummarySchema = z.object({
  id: Id,
  name: z.string(),
  code: z.string(),
  timezone: z.string(),
});

export const MeResponseSchema = z.object({
  user: UserSummarySchema,
  institution: InstitutionSummarySchema,
  roles: z.array(RoleAssignmentSchema),
  /** Permissions granted at institution or department scope (course-level via /courses/:id/me). */
  permissions: z.array(z.enum(PERMISSIONS)),
  /** When the user signed in before the current sign-in (null on first sign-in). */
  previousLoginAt: IsoDateTime.nullable(),
  /** What the institution lets teachers and students use (admin → Access). */
  access: z.object({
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
  }),
  maintenance: z.object({ enabled: z.boolean(), message: z.string() }),
  /** Institution policies the app shows and starts new work with (admin → Institution). */
  policy: z.object({
    attendanceThreshold: z.number(),
    latePenaltyPerDayPct: z.number(),
    maxLatePenaltyPct: z.number(),
    defaultMaxAttempts: z.number(),
    experimentLanguage: z.enum(['python', 'c', 'cpp', 'java', 'javascript']),
  }),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const LoginResponseSchema = z.object({
  accessToken: z.string(),
  /** Seconds until the access token expires. */
  expiresIn: z.number().int(),
  /** Present only for mobile clients (`X-Client: mobile`); web receives an httpOnly cookie. */
  refreshToken: z.string().optional(),
  me: MeResponseSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const RefreshRequestSchema = z.object({ refreshToken: z.string().optional() });
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: PasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/* ───────────── Forgot password (email → one-time code → new password) ───────────── */

export const RESET_CODE_LENGTH = 6;

export const EmailSchema = z
  .string({ error: 'Enter your email address.' })
  .trim()
  .toLowerCase()
  .min(1, 'Enter your email address.')
  .max(254, 'That email address is too long.')
  .pipe(z.email('Enter a valid email address, like name@college.edu.'));

export const ForgotPasswordRequestSchema = z.object({ email: EmailSchema });
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

/** Identical for every address, registered or not, so the endpoint never reveals who has an account. */
export interface ForgotPasswordResponse {
  /** Seconds before another code can be requested. */
  resendAfterSec: number;
  /** Seconds a code stays valid. */
  expiresInSec: number;
}

export const VerifyResetCodeRequestSchema = z.object({
  email: EmailSchema,
  code: z
    .string({ error: `Enter the ${RESET_CODE_LENGTH}-digit code.` })
    .trim()
    .regex(new RegExp(`^\\d{${RESET_CODE_LENGTH}}$`), `Enter the ${RESET_CODE_LENGTH}-digit code.`),
});
export type VerifyResetCodeRequest = z.infer<typeof VerifyResetCodeRequestSchema>;

export interface VerifyResetCodeResponse {
  /** Short-lived ticket that allows exactly one password change. Keep it in memory only. */
  resetToken: string;
  expiresInSec: number;
}

/** The new-password form (also used on its own by the web form). */
export const NewPasswordSchema = z
  .object({
    newPassword: PasswordSchema,
    confirmPassword: z
      .string({ error: 'Re-enter the new password.' })
      .min(1, 'Re-enter the new password.'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: "Passwords don't match.",
  });
export type NewPasswordForm = z.infer<typeof NewPasswordSchema>;

export const ResetPasswordRequestSchema = NewPasswordSchema.and(
  z.object({ resetToken: z.string({ error: 'Start again.' }).min(16).max(200) }),
);
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const SessionSchema = z.object({
  id: Id,
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  createdAt: IsoDateTime,
  lastUsedAt: IsoDateTime,
  current: z.boolean(),
});
export type Session = z.infer<typeof SessionSchema>;
