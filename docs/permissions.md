# Permissions

Authorization follows **RBAC with scopes**. A user holds role assignments, and each assignment applies at a scope. A permission is granted when **some role assignment whose scope contains the target resource** includes that permission.

```
Institution ⊃ Department ⊃ Course ⊃ (Section, Activity, Submission, Lab submission…)
```

Roles are **never** chosen at login. Only an authorized administrator assigns them. The backend resolves them on every request.

## 1. Roles

| Role                | Scope       | Granted by                                     | Notes                                                                     |
| ------------------- | ----------- | ---------------------------------------------- | ------------------------------------------------------------------------- |
| `INSTITUTION_ADMIN` | institution | Institution admin (bootstrap: seed/CLI)        | Full administrative authority                                             |
| `DEPARTMENT_ADMIN`  | department  | Institution admin                              | Admin powers limited to one department                                    |
| `TEACHER`           | institution | Admin                                          | Staff identity. Gives **no** course access alone                          |
| `STUDENT`           | institution | Admin / CSV import                             | Learner identity. Gives **no** course access alone                        |
| `COURSE_TEACHER`    | course      | Admin (via `course_teachers`)                  | Full control of the course's teaching and grading                         |
| `COURSE_ASSISTANT`  | course      | Admin or the course teacher                    | Grade, review and attend. Cannot publish, configure or change grade rules |
| `COURSE_STUDENT`    | course      | Admin (via `course_enrolments`, active status) | Learner access to a course                                                |

`COURSE_*` roles come from the `course_teachers` and `course_enrolments` rows, not from separate assignments. That way the enrolment remains the single source of truth.

### Guard rails (enforced in code, tested)

- Nobody can change their own roles or permissions.
- A `DEPARTMENT_ADMIN` cannot grant `INSTITUTION_ADMIN` and cannot act outside their department.
- The last active `INSTITUTION_ADMIN` cannot be removed or suspended.
- A suspended account fails authentication; its existing sessions are revoked immediately.
- An enrolment that is `SUSPENDED` or `COMPLETED` keeps **read access to the student's own records** but blocks new submissions.

## 2. Permission catalogue and matrix

Legend: ✅ allowed · ◐ only within own scope / own records · — denied
Columns: **IA** institution admin · **DA** department admin · **CT** course teacher · **CA** course assistant · **CS** course student

### Identity and institution

| Permission                                                 | IA  | DA                     | CT               | CA               | CS     |
| ---------------------------------------------------------- | --- | ---------------------- | ---------------- | ---------------- | ------ |
| `institution.manage` (settings, academic years, semesters) | ✅  | —                      | —                | —                | —      |
| `department.manage`                                        | ✅  | ◐ own                  | —                | —                | —      |
| `batch.manage`                                             | ✅  | ◐                      | —                | —                | —      |
| `user.read`                                                | ✅  | ◐ dept                 | ◐ course members | ◐ course members | ◐ self |
| `user.create` / `user.import`                              | ✅  | ◐ dept                 | —                | —                | —      |
| `user.update` / `user.suspend`                             | ✅  | ◐ dept                 | —                | —                | —      |
| `role.assign`                                              | ✅  | ◐ (non-IA roles, dept) | —                | —                | —      |
| `audit.read`                                               | ✅  | ◐ dept                 | ◐ own course     | —                | —      |
| `system.health.read`                                       | ✅  | —                      | —                | —                | —      |

Every user can always read and update their own profile (name, avatar, password, notification preferences).

### Courses and content

| Permission                                 | IA  | DA  | CT                | CA  | CS                      |
| ------------------------------------------ | --- | --- | ----------------- | --- | ----------------------- |
| `course.create` / `course.archive`         | ✅  | ◐   | —                 | —   | —                       |
| `course.read`                              | ✅  | ◐   | ✅                | ✅  | ◐ published only        |
| `course.update` (info, settings, sections) | ✅  | ◐   | ✅                | —   | —                       |
| `course.staff.manage` (assign teachers)    | ✅  | ◐   | ◐ assistants only | —   | —                       |
| `course.enrolment.manage`                  | ✅  | ◐   | —                 | —   | —                       |
| `course.members.read`                      | ✅  | ◐   | ✅                | ✅  | ◐ names only            |
| `resource.manage` (create, edit, publish)  | ✅  | ◐   | ✅                | —   | —                       |
| `resource.read`                            | ✅  | ◐   | ✅                | ✅  | ◐ published + available |

### Assignments

| Permission                                   | IA  | DA  | CT  | CA  | CS          |
| -------------------------------------------- | --- | --- | --- | --- | ----------- |
| `assignment.manage`                          | ✅  | ◐   | ✅  | —   | —           |
| `assignment.read`                            | ✅  | ◐   | ✅  | ✅  | ◐ published |
| `submission.create` (draft / submit)         | —   | —   | —   | —   | ◐ own       |
| `submission.read`                            | ✅  | ◐   | ✅  | ✅  | ◐ own       |
| `submission.grade` (score, rubric, feedback) | —   | —   | ✅  | ✅  | —           |
| `submission.return` (request correction)     | —   | —   | ✅  | ✅  | —           |
| `grade.release`                              | —   | —   | ✅  | —   | —           |
| `deadline.extend` (per-student extension)    | —   | —   | ✅  | —   | —           |

### Laboratory

| Permission                                     | IA  | DA  | CT  | CA  | CS          |
| ---------------------------------------------- | --- | --- | --- | --- | ----------- |
| `experiment.manage`                            | ✅  | ◐   | ✅  | —   | —           |
| `experiment.read`                              | ✅  | ◐   | ✅  | ✅  | ◐ published |
| `labwork.submit` (submit code for review)      | —   | —   | —   | —   | ◐ own       |
| `labwork.read`                                 | ✅  | ◐   | ✅  | ✅  | ◐ own       |
| `labwork.review` (comment, request correction) | —   | —   | ✅  | ✅  | —           |
| `labwork.verify`                               | —   | —   | ✅  | —   | —           |

### Quizzes

| Permission                                       | IA  | DA  | CT  | CA  | CS                         |
| ------------------------------------------------ | --- | --- | --- | --- | -------------------------- |
| `questionbank.manage`                            | ✅  | ◐   | ✅  | —   | —                          |
| `quiz.manage`                                    | ✅  | ◐   | ✅  | —   | —                          |
| `quiz.attempt`                                   | —   | —   | —   | —   | ◐ own, if eligible         |
| `quiz.attempt.read`                              | ✅  | ◐   | ✅  | ✅  | ◐ own, per review settings |
| `quiz.attempt.grade` (manual questions, regrade) | —   | —   | ✅  | ✅  | —                          |

### Gradebook

| Permission                                  | IA  | DA  | CT  | CA  | CS  |
| ------------------------------------------- | --- | --- | --- | --- | --- |
| `gradebook.configure` (categories, weights) | —   | —   | ✅  | —   | —   |
| `gradebook.read` (all students)             | ✅  | ◐   | ✅  | ✅  | —   |
| `gradebook.read.own` (released grades only) | —   | —   | —   | —   | ✅  |
| `grade.override` (with mandatory reason)    | —   | —   | ✅  | —   | —   |
| `gradebook.export`                          | ✅  | ◐   | ✅  | —   | —   |

### AI and execution (gateways)

| Permission                                          | IA  | DA  | CT  | CA  | CS                       |
| --------------------------------------------------- | --- | --- | --- | --- | ------------------------ |
| `ai.tutor.use`                                      | —   | —   | ✅  | ✅  | ✅ (course context only) |
| `ai.teacher.use`                                    | —   | —   | ✅  | —   | —                        |
| `execution.run`                                     | —   | —   | ✅  | ✅  | ✅                       |
| `integration.manage` (AI/execution endpoints, keys) | ✅  | —   | —   | —   | —                        |

## 3. Implementation

- Permissions are string constants in `packages/contracts/src/permissions.ts` (the web uses them only to hide controls; the backend enforces them).
- The backend has an `@RequirePermission('submission.grade', scopeFrom)` decorator plus a `PolicyService.can(user, permission, resource)` for checks inside services. A guard that resolves the scope loads the resource's course or department.
- **Ownership rules** (◐ own) live in domain services, e.g. `SubmissionService.assertOwner(...)`, not in controllers.
- The resolved permissions for the current user are returned by `GET /v1/me` (global) and `GET /v1/courses/:id/me` (course-scoped) so clients can render the right UI.
- Denials return `403 FORBIDDEN`. When a resource exists but is not visible to the caller, return `404 NOT_FOUND` so we don't reveal its existence.
- Test coverage: a table-driven test iterates **every row of this matrix** per role against the real guards.
