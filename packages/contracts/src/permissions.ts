/**
 * Roles and permissions — mirrors docs/permissions.md.
 * The backend enforces these; clients use them only to decide what to show.
 */

export const SystemRole = {
  INSTITUTION_ADMIN: 'INSTITUTION_ADMIN',
  DEPARTMENT_ADMIN: 'DEPARTMENT_ADMIN',
  TEACHER: 'TEACHER',
  STUDENT: 'STUDENT',
} as const;
export type SystemRole = (typeof SystemRole)[keyof typeof SystemRole];

export const CourseRole = {
  COURSE_TEACHER: 'COURSE_TEACHER',
  COURSE_ASSISTANT: 'COURSE_ASSISTANT',
  COURSE_STUDENT: 'COURSE_STUDENT',
} as const;
export type CourseRole = (typeof CourseRole)[keyof typeof CourseRole];

export type Role = SystemRole | CourseRole;

export const ScopeType = {
  INSTITUTION: 'INSTITUTION',
  DEPARTMENT: 'DEPARTMENT',
  COURSE: 'COURSE',
} as const;
export type ScopeType = (typeof ScopeType)[keyof typeof ScopeType];

export const PERMISSIONS = [
  // identity & institution
  'institution.manage',
  'department.manage',
  'batch.manage',
  'user.read',
  'user.create',
  'user.import',
  'user.update',
  'user.suspend',
  'role.assign',
  'audit.read',
  'system.health.read',
  'integration.manage',
  // courses & content
  'course.create',
  'course.archive',
  'course.read',
  'course.update',
  'course.staff.manage',
  'course.enrolment.manage',
  'course.members.read',
  'resource.manage',
  'resource.read',
  // assignments
  'assignment.manage',
  'assignment.read',
  'submission.create',
  'submission.read',
  'submission.grade',
  'submission.return',
  'grade.release',
  'deadline.extend',
  // laboratory
  'experiment.manage',
  'experiment.read',
  'labwork.submit',
  'labwork.read',
  'labwork.review',
  'labwork.verify',
  // quizzes
  'questionbank.manage',
  'quiz.manage',
  'quiz.attempt',
  'quiz.attempt.read',
  'quiz.attempt.grade',
  // gradebook
  'gradebook.configure',
  'gradebook.read',
  'gradebook.read.own',
  'grade.override',
  'gradebook.export',
  // AI & execution
  'ai.tutor.use',
  'ai.teacher.use',
  'execution.run',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * Role → permission grants. "Own"/"published only" restrictions (◐ in the matrix)
 * are enforced in domain services, not here: this table answers
 * "may this role attempt the operation within its scope at all?".
 */
const P = (...p: Permission[]) => p;

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  // Main Admin: runs the institution (departments, people, roles, settings, oversight) and
  // course administration (create, archive, staff, enrolment). No teaching or grading.
  INSTITUTION_ADMIN: P(
    'institution.manage',
    'department.manage',
    'batch.manage',
    'user.read',
    'user.create',
    'user.import',
    'user.update',
    'user.suspend',
    'role.assign',
    'audit.read',
    'system.health.read',
    'integration.manage',
    'course.create',
    'course.archive',
    'course.read',
    'course.staff.manage',
    'course.enrolment.manage',
    'course.members.read',
    'gradebook.read',
    'gradebook.export',
  ),
  // HOD / Coordinator: enrolment and department records in their own department. No course
  // creation, content, teaching, grading or role assignment. Teaching needs an explicit TEACHER role.
  DEPARTMENT_ADMIN: P(
    'department.manage',
    'batch.manage',
    'user.read',
    'user.create',
    'user.import',
    'user.update',
    'user.suspend',
    'audit.read',
    'course.read',
    'course.enrolment.manage',
    'course.members.read',
  ),
  // Institution-level identity roles grant no course access by themselves.
  TEACHER: P(),
  STUDENT: P(),
  COURSE_TEACHER: P(
    'user.read',
    'audit.read',
    'course.read',
    'course.update',
    'course.staff.manage',
    'course.members.read',
    'resource.manage',
    'resource.read',
    'assignment.manage',
    'assignment.read',
    'submission.read',
    'submission.grade',
    'submission.return',
    'grade.release',
    'deadline.extend',
    'experiment.manage',
    'experiment.read',
    'labwork.read',
    'labwork.review',
    'labwork.verify',
    'questionbank.manage',
    'quiz.manage',
    'quiz.attempt.read',
    'quiz.attempt.grade',
    'gradebook.configure',
    'gradebook.read',
    'grade.override',
    'gradebook.export',
    'ai.tutor.use',
    'ai.teacher.use',
    'execution.run',
  ),
  COURSE_ASSISTANT: P(
    'user.read',
    'course.read',
    'course.members.read',
    'resource.read',
    'assignment.read',
    'submission.read',
    'submission.grade',
    'submission.return',
    'experiment.read',
    'labwork.read',
    'labwork.review',
    'quiz.attempt.read',
    'quiz.attempt.grade',
    'gradebook.read',
    'ai.tutor.use',
    'execution.run',
  ),
  COURSE_STUDENT: P(
    'user.read',
    'course.read',
    'course.members.read',
    'resource.read',
    'assignment.read',
    'submission.create',
    'submission.read',
    'experiment.read',
    'labwork.submit',
    'labwork.read',
    'quiz.attempt',
    'quiz.attempt.read',
    'gradebook.read.own',
    'ai.tutor.use',
    'execution.run',
  ),
};

export function permissionsFor(roles: Iterable<Role>): Set<Permission> {
  const out = new Set<Permission>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r]) out.add(p);
  return out;
}
