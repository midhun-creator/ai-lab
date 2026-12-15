import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(14),
  /** Endpoint the API uses to reach storage (a service name such as http://storage:9000 inside Docker). */
  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  /** Endpoint browsers use for presigned URLs; defaults to S3_ENDPOINT when the API runs on the host. */
  S3_PUBLIC_ENDPOINT: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** RustFS/MinIO need path-style URLs (http://host/bucket/key). */
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().default(''),
  S3_SECRET_KEY: z.string().default(''),
  S3_BUCKET: z.string().default('ailab-files'),
  /** Per-IP sign-in requests per minute (account lockout is separate). */
  LOGIN_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(20),
  SMTP_URL: z.string().default('smtp://localhost:1025'),
  /** Sender shown on e-mails the platform sends (password reset codes and notices). */
  MAIL_FROM: z.string().default('AI LAB <no-reply@ailab.local>'),
  /** Per-IP limit for each forgot-password step (request code, verify code, set password). */
  RESET_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(10),
  /** Forgot-password answers take at least this long, so timing cannot reveal which addresses have accounts. */
  RESET_MIN_RESPONSE_MS: z.coerce.number().int().min(0).default(400),
  /** Hardware track: code execution gateway. Empty until the service is connected. */
  EXECUTION_GATEWAY_URL: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Hardware track: AI gateway (tutor and code feedback). Empty until the service is connected. */
  AI_GATEWAY_URL: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Where `pnpm backup` writes (admin → System lists and verifies them). Default: <repo>/backups. */
  BACKUP_DIR: z.string().default(''),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

/** Validated environment. Fails fast at startup with a readable message. */
export function env(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** For tests that change process.env between runs. */
export function resetEnvCache() {
  cached = undefined;
}
