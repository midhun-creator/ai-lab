/** The one name for each role, used on every screen (docs/permissions.md). */
export const ROLE_LABEL: Record<string, string> = {
  INSTITUTION_ADMIN: 'Main Admin',
  DEPARTMENT_ADMIN: 'HOD / Coordinator',
  TEACHER: 'Teacher',
  STUDENT: 'Student',
};

export function primaryRoleLabel(roles: { role: string }[]) {
  const order = ['INSTITUTION_ADMIN', 'DEPARTMENT_ADMIN', 'TEACHER', 'STUDENT'];
  const r = order.find((o) => roles.some((x) => x.role === o));
  return r ? ROLE_LABEL[r]! : 'Member';
}
