import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@ailab/contracts';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../common/app-error.js';
import { IN_MAINTENANCE, IS_PUBLIC, REQUIRED_PERMISSIONS } from '../common/decorators.js';
import { PolicyService } from '../iam/policy.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AuthService } from './auth.service.js';

/**
 * Global guard: every route requires authentication unless marked @Public().
 * Then checks @RequirePermission() at institution scope or in any department the caller administers;
 * services narrow department/course scope further with PolicyService.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly policy: PolicyService,
    private readonly settings: SettingsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw AppError.unauthenticated();
    req.principal = await this.auth.authenticate(header.slice(7).trim());
    if (!this.reflector.getAllAndOverride<boolean>(IN_MAINTENANCE, targets)) {
      const admin = req.principal.roles.some(
        (r) => r.role === 'INSTITUTION_ADMIN' || r.role === 'DEPARTMENT_ADMIN',
      );
      await this.settings.assertNotMaintenance(req.principal.institutionId, admin);
    }

    const required = this.reflector.getAllAndOverride<Permission[]>(REQUIRED_PERMISSIONS, targets);
    if (required?.length) {
      for (const p of required) {
        if (!this.policy.canSomewhere(req.principal, p)) throw AppError.forbidden();
      }
    }
    return true;
  }
}
