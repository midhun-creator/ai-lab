import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { ERROR_MESSAGES, ErrorCode, type Problem } from '@ailab/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppError, statusFor } from './app-error.js';
import { zodToFieldErrors } from './zod.pipe.js';

const TITLES: Partial<Record<number, string>> = {
  400: 'Bad request',
  401: 'Authentication required',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  412: 'Precondition failed',
  413: 'Payload too large',
  422: 'Unprocessable request',
  429: 'Too many requests',
  503: 'Service unavailable',
  500: 'Internal error',
};

const HTTP_TO_CODE: Record<number, ErrorCode> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.UNAUTHENTICATED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  412: ErrorCode.PRECONDITION_FAILED,
  413: ErrorCode.PAYLOAD_TOO_LARGE,
  415: ErrorCode.BAD_REQUEST,
  422: ErrorCode.VALIDATION_FAILED,
  429: ErrorCode.RATE_LIMITED,
  503: ErrorCode.SERVICE_UNAVAILABLE,
};

/** Converts every thrown error into an RFC 9457 problem+json response. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemFilter');

  constructor(private readonly prisma: PrismaService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<FastifyRequest>();
    const reply = ctx.getResponse<FastifyReply>();
    const problem = this.toProblem(exception);
    problem.traceId = String(req.id);

    if (problem.status >= 500 && problem.code !== ErrorCode.SERVICE_UNAVAILABLE) {
      this.logger.error({ err: exception, traceId: req.id }, 'Unhandled error');
      // Kept for admin → System → Errors. Never the request body; the message only.
      const message = exception instanceof Error ? exception.message : String(exception);
      this.prisma.systemError
        .create({
          data: {
            method: req.method,
            path: (req.url ?? '').split('?')[0]!.slice(0, 300),
            status: problem.status,
            message: message.slice(0, 1000),
            traceId: String(req.id),
            userId: req.principal?.userId ?? null,
          },
        })
        .catch(() => undefined);
    }

    const headers: Record<string, string> = { 'content-type': 'application/problem+json' };
    if (exception instanceof HttpException && problem.status === 429) {
      const res = exception.getResponse() as { retryAfter?: number };
      if (res?.retryAfter) headers['retry-after'] = String(res.retryAfter);
    }
    void reply.status(problem.status).headers(headers).send(problem);
  }

  private toProblem(e: unknown): Problem {
    if (e instanceof AppError) return this.build(e.code, e.message, e.errors);

    if (e instanceof ZodError) {
      const errors = zodToFieldErrors(e);
      return this.build(ErrorCode.VALIDATION_FAILED, undefined, errors);
    }

    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002') return this.build(ErrorCode.DUPLICATE);
      if (e.code === 'P2025') return this.build(ErrorCode.NOT_FOUND);
      if (e.code === 'P2003')
        return this.build(ErrorCode.CONFLICT, 'A related record prevents this change.');
    }

    // Fastify-native errors (body too large, bad JSON, rate limit) and Nest HttpExceptions.
    const status =
      e instanceof HttpException
        ? e.getStatus()
        : typeof (e as { statusCode?: unknown })?.statusCode === 'number'
          ? (e as { statusCode: number }).statusCode
          : 500;
    if (status < 500 || status === 503) {
      const code = HTTP_TO_CODE[status] ?? ErrorCode.BAD_REQUEST;
      const detail = e instanceof HttpException ? undefined : (e as Error)?.message || undefined;
      return this.build(code, status === 404 ? 'Route not found.' : detail);
    }
    return this.build(ErrorCode.INTERNAL);
  }

  private build(code: ErrorCode, detail?: string, errors?: Problem['errors']): Problem {
    const status = statusFor(code);
    return {
      type: `https://ailab.dev/errors/${code.toLowerCase().replaceAll('_', '-')}`,
      title: TITLES[status] ?? 'Error',
      status,
      code,
      detail: detail ?? ERROR_MESSAGES[code],
      ...(errors?.length ? { errors } : {}),
    };
  }
}
