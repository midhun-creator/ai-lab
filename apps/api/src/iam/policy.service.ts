import { Injectable } from '@nestjs/common';
import {
  type Permission,
  type RoleAssignment,
  ROLE_PERMISSIONS,
  permissionsFor,
} from '@ailab/contracts';
import { AppError } from '../common/app-error.js';
import type { Principal } from './principal.js';

/**
 * The single place that answers "may this principal do X here?".
 * Scope hierarchy: institution ⊃ department ⊃ course. Course scopes are added with the courses module.
 */
@Injectable()
export class PolicyService {
  buildPrincipal(args: {
    userId: string;
    sessionId: string;
    institutionId: string;
    roles: RoleAssignment[];
  }): Principal {
    const institutionRoles = args.roles
      .filter((r) => r.scopeType === 'INSTITUTION')
      .map((r) => r.role);
    const departmentPermissions = new Map<string, Set<Permission>>();
    for (const r of args.roles) {
      if (r.scopeType !== 'DEPARTMENT') continue;
      const set = departmentPermissions.get(r.scopeId) ?? new Set<Permission>();
      for (const p of ROLE_PERMISSIONS[r.role]) set.add(p);
      departmentPermissions.set(r.scopeId, set);
    }
    return {
      ...args,
      institutionPermissions: permissionsFor(institutionRoles),
      departmentPermissions,
    };
  }

  /** Permission anywhere at institution level, or in a given department. */
  can(p: Principal, permission: Permission, scope?: { departmentId?: string | null }): boolean {
    if (p.institutionPermissions.has(permission)) return true;
    if (scope?.departmentId) {
      return p.departmentPermissions.get(scope.departmentId)?.has(permission) ?? false;
    }
    return false;
  }

  /** True if the principal holds the permission at institution scope or in any department. */
  canSomewhere(p: Principal, permission: Permission): boolean {
    if (p.institutionPermissions.has(permission)) return true;
    for (const set of p.departmentPermissions.values()) if (set.has(permission)) return true;
    return false;
  }

  assert(p: Principal, permission: Permission, scope?: { departmentId?: string | null }) {
    if (!this.can(p, permission, scope)) throw AppError.forbidden();
  }

  /** Union of institution-level and department-level permissions (for UI hints). */
  effectivePermissions(p: Principal): Permission[] {
    const all = new Set(p.institutionPermissions);
    for (const set of p.departmentPermissions.values()) for (const perm of set) all.add(perm);
    return [...all].sort();
  }

  hasRole(p: Principal, role: RoleAssignment['role']) {
    return p.roles.some((r) => r.role === role);
  }
}
