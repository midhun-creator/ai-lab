import { describe, expect, it } from 'vitest';
import { PERMISSIONS, ROLE_PERMISSIONS, type Permission, type Role } from '@ailab/contracts';
import { PolicyService } from './policy.service.js';

const policy = new PolicyService();
const INST = '00000000-0000-7000-8000-000000000001';
const DEPT_A = '00000000-0000-7000-8000-00000000000a';
const DEPT_B = '00000000-0000-7000-8000-00000000000b';

function principal(roles: Parameters<PolicyService['buildPrincipal']>[0]['roles']) {
  return policy.buildPrincipal({ userId: 'u', sessionId: 's', institutionId: INST, roles });
}

describe('ROLE_PERMISSIONS (docs/permissions.md)', () => {
  it('only references known permissions', () => {
    const known = new Set<string>(PERMISSIONS);
    for (const perms of Object.values(ROLE_PERMISSIONS)) {
      for (const p of perms) expect(known.has(p)).toBe(true);
    }
  });

  it('gives institution identity roles no course access by themselves', () => {
    expect(ROLE_PERMISSIONS.TEACHER).toHaveLength(0);
    expect(ROLE_PERMISSIONS.STUDENT).toHaveLength(0);
  });

  // Rows from the matrix that are security-critical, as [role, permission, allowed].
  const rows: [Role, Permission, boolean][] = [
    ['INSTITUTION_ADMIN', 'role.assign', true],
    ['INSTITUTION_ADMIN', 'submission.grade', false], // admins do not grade
    ['INSTITUTION_ADMIN', 'labwork.verify', false],
    ['DEPARTMENT_ADMIN', 'institution.manage', false],
    ['DEPARTMENT_ADMIN', 'integration.manage', false],
    ['INSTITUTION_ADMIN', 'assignment.manage', false], // admins do not teach
    ['INSTITUTION_ADMIN', 'quiz.manage', false],
    ['INSTITUTION_ADMIN', 'resource.manage', false],
    ['INSTITUTION_ADMIN', 'course.create', true],
    ['INSTITUTION_ADMIN', 'course.enrolment.manage', true],
    ['DEPARTMENT_ADMIN', 'course.enrolment.manage', true],
    ['DEPARTMENT_ADMIN', 'course.create', false], // HODs do not create or run courses
    ['DEPARTMENT_ADMIN', 'course.archive', false],
    ['DEPARTMENT_ADMIN', 'course.staff.manage', false],
    ['DEPARTMENT_ADMIN', 'role.assign', false], // role assignment is the Main Admin's
    ['DEPARTMENT_ADMIN', 'assignment.manage', false],
    ['DEPARTMENT_ADMIN', 'quiz.manage', false],
    ['DEPARTMENT_ADMIN', 'gradebook.read', false],
    ['COURSE_TEACHER', 'labwork.verify', true],
    ['COURSE_TEACHER', 'grade.release', true],
    ['COURSE_TEACHER', 'course.enrolment.manage', false],
    ['COURSE_ASSISTANT', 'labwork.review', true],
    ['COURSE_ASSISTANT', 'labwork.verify', false],
    ['COURSE_ASSISTANT', 'grade.release', false],
    ['COURSE_ASSISTANT', 'assignment.manage', false],
    ['COURSE_STUDENT', 'submission.create', true],
    ['COURSE_STUDENT', 'submission.grade', false],
    ['COURSE_STUDENT', 'gradebook.read', false],
    ['COURSE_STUDENT', 'gradebook.read.own', true],
    ['COURSE_STUDENT', 'grade.override', false],
  ];
  it.each(rows)('%s → %s = %s', (role, perm, allowed) => {
    expect(ROLE_PERMISSIONS[role].includes(perm)).toBe(allowed);
  });
});

describe('PolicyService scopes', () => {
  it('institution admin is allowed everywhere it holds the permission', () => {
    const p = principal([{ role: 'INSTITUTION_ADMIN', scopeType: 'INSTITUTION', scopeId: INST }]);
    expect(policy.can(p, 'user.create')).toBe(true);
    expect(policy.can(p, 'user.create', { departmentId: DEPT_B })).toBe(true);
  });

  it('department admin is limited to its own department', () => {
    const p = principal([{ role: 'DEPARTMENT_ADMIN', scopeType: 'DEPARTMENT', scopeId: DEPT_A }]);
    expect(policy.can(p, 'user.create', { departmentId: DEPT_A })).toBe(true);
    expect(policy.can(p, 'user.create', { departmentId: DEPT_B })).toBe(false);
    expect(policy.can(p, 'user.create')).toBe(false); // no institution-wide grant
    expect(policy.canSomewhere(p, 'user.create')).toBe(true);
    expect(policy.canSomewhere(p, 'institution.manage')).toBe(false);
  });

  it('teachers and students hold no administrative permissions', () => {
    for (const role of ['TEACHER', 'STUDENT'] as const) {
      const p = principal([{ role, scopeType: 'INSTITUTION', scopeId: INST }]);
      expect(policy.effectivePermissions(p)).toEqual([]);
      expect(() => policy.assert(p, 'user.read')).toThrow();
    }
  });
});
