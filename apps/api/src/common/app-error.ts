import { ERROR_MESSAGES, ErrorCode, type FieldError } from '@ailab/contracts';

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  TOKEN_EXPIRED: 401,
  INVALID_CREDENTIALS: 401,
  ACCOUNT_SUSPENDED: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DUPLICATE: 409,
  INVALID_STATE_TRANSITION: 409,
  PRECONDITION_FAILED: 412,
  PAYLOAD_TOO_LARGE: 413,
  VALIDATION_FAILED: 422,
  DEADLINE_PASSED: 422,
  ATTEMPT_LIMIT_REACHED: 422,
  RATE_LIMITED: 429,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL: 500,
};

/**
 * The single error type thrown by domain and application code.
 * The ProblemFilter turns it into an RFC 9457 response.
 */
export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    detail?: string,
    readonly errors?: FieldError[],
  ) {
    super(detail ?? ERROR_MESSAGES[code]);
    this.status = STATUS[code];
  }

  static notFound(what = 'Resource') {
    return new AppError(ErrorCode.NOT_FOUND, `${what} not found.`);
  }
  static forbidden(detail?: string) {
    return new AppError(ErrorCode.FORBIDDEN, detail);
  }
  static unauthenticated(detail?: string) {
    return new AppError(ErrorCode.UNAUTHENTICATED, detail);
  }
  static invalidTransition(from: string, action: string) {
    return new AppError(ErrorCode.INVALID_STATE_TRANSITION, `Cannot ${action} while ${from}.`);
  }
  static validation(errors: FieldError[], detail?: string) {
    return new AppError(
      ErrorCode.VALIDATION_FAILED,
      detail ?? `${errors.length} field${errors.length === 1 ? ' is' : 's are'} invalid.`,
      errors,
    );
  }
}

export function statusFor(code: ErrorCode) {
  return STATUS[code];
}
