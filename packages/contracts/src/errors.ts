/** Error codes shared by API, web and mobile — see docs/api-conventions.md. */
export const ErrorCode = {
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  DUPLICATE: 'DUPLICATE',
  INVALID_STATE_TRANSITION: 'INVALID_STATE_TRANSITION',
  PRECONDITION_FAILED: 'PRECONDITION_FAILED',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  DEADLINE_PASSED: 'DEADLINE_PASSED',
  ATTEMPT_LIMIT_REACHED: 'ATTEMPT_LIMIT_REACHED',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL: 'INTERNAL',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

// Plain types, not zod schemas: nothing validates these at runtime, and a schema here would
// pull zod into every client bundle that imports an error code.
export interface FieldError {
  path: string;
  code: string;
  message: string;
}

/** RFC 9457 problem+json body. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  code: ErrorCode;
  detail?: string;
  errors?: FieldError[];
  traceId?: string;
}

/** Default user-facing messages (clients may localise). */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  BAD_REQUEST: 'The request could not be understood.',
  UNAUTHENTICATED: 'Please sign in to continue.',
  TOKEN_EXPIRED: 'Your session has expired. Please sign in again.',
  INVALID_CREDENTIALS: 'Incorrect username or password.',
  ACCOUNT_SUSPENDED: 'This account is not active. Contact your administrator.',
  FORBIDDEN: 'You do not have permission to do that.',
  NOT_FOUND: 'We could not find what you were looking for.',
  CONFLICT: 'This item was changed by someone else. Refresh and try again.',
  DUPLICATE: 'This already exists.',
  INVALID_STATE_TRANSITION: 'This action is not available in the current state.',
  PRECONDITION_FAILED: 'This item was changed elsewhere. Refresh and try again.',
  PAYLOAD_TOO_LARGE: 'The file or request is too large.',
  VALIDATION_FAILED: 'Please check the highlighted fields.',
  DEADLINE_PASSED: 'The deadline for this activity has passed.',
  ATTEMPT_LIMIT_REACHED: 'You have used all the allowed attempts.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  SERVICE_UNAVAILABLE: 'This service is currently unavailable.',
  INTERNAL: 'Something went wrong on our side. Please try again.',
};
