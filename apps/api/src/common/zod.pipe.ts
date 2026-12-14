import { type PipeTransform } from '@nestjs/common';
import type { FieldError } from '@ailab/contracts';
import type { ZodError, ZodType } from 'zod';
import { AppError } from './app-error.js';

export function zodToFieldErrors(error: ZodError): FieldError[] {
  return error.issues.map((i) => ({
    path: i.path.map(String).join('.') || '(root)',
    code: i.code,
    message: i.message,
  }));
}

/**
 * Validates and parses a request part against a shared contract schema.
 * Usage: `@Body(new ZodPipe(LoginRequestSchema)) body: LoginRequest`
 */
export class ZodPipe<T extends ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown) {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) throw AppError.validation(zodToFieldErrors(result.error));
    return result.data;
  }
}
