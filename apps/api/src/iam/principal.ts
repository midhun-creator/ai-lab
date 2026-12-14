import type { Permission, RoleAssignment } from '@ailab/contracts';

/** The authenticated caller, resolved from the database on every request. */
export interface Principal {
  userId: string;
  sessionId: string;
  institutionId: string;
  roles: RoleAssignment[];
  /** Permissions held at institution scope. */
  institutionPermissions: ReadonlySet<Permission>;
  /** Permissions held per department (DEPARTMENT_ADMIN assignments). */
  departmentPermissions: ReadonlyMap<string, ReadonlySet<Permission>>;
}
