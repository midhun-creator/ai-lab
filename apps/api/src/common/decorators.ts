import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@ailab/contracts';
import type { FastifyRequest } from 'fastify';
import type { Principal } from '../iam/principal.js';

export const IS_PUBLIC = 'ailab:public';
/** Marks a route as not requiring authentication. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const IN_MAINTENANCE = 'ailab:maintenance-ok';
/** Keeps a route open to everyone while maintenance is on (sign-in state, sign-out). */
export const AllowInMaintenance = () => SetMetadata(IN_MAINTENANCE, true);

export const REQUIRED_PERMISSIONS = 'ailab:permissions';
/**
 * Requires the caller to hold every listed permission at institution/department scope.
 * Course-scoped checks are done in services via PolicyService.
 */
export const RequirePermission = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

/** The authenticated principal (set by AuthGuard). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const req = ctx.switchToHttp().getRequest<FastifyRequest>();
  if (!req.principal) throw new Error('CurrentUser used on a public route');
  return req.principal;
});

export interface RequestMeta {
  ip: string;
  userAgent: string | null;
  traceId: string;
}

export const ReqMeta = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestMeta => {
  const req = ctx.switchToHttp().getRequest<FastifyRequest>();
  return { ip: req.ip, userAgent: req.headers['user-agent'] ?? null, traceId: String(req.id) };
});

declare module 'fastify' {
  interface FastifyRequest {
    principal?: Principal;
  }
}
