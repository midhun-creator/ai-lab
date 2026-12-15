# Permissions

Authorization follows **RBAC with scopes**. A user holds role assignments, and each assignment applies at a scope. A permission is granted when **some role assignment whose scope contains the target resource** includes that permission.

```
Institution ⊃ Department ⊃ Course ⊃ (Section, Activity, Submission, Lab submission…)
```

Roles are **never** chosen at login. Only an authorized administrator assigns them. The backend resolves them on every request.

## 1. Roles

Four roles, one name each on every screen (`apps/web/src/lib/roles.ts`):

| Role (code)                                | Scope       | Granted by                               | Does                                                                                                                                                  | Does not                                                                                                                      |
| ------------------------------------------ | ----------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Main Admin** (`INSTITUTION_ADMIN`)       | institution | Main Admin (bootstrap: seed/CLI)         | Departments, people, **all role assignment**, settings, audit, system; course administration: create, publish, archive, staff, enrol                  | Teach, grade, take attendance, edit course content                                                                            |
| **HOD / Coordinator** (`DEPARTMENT_ADMIN`) | department  | Main Admin                               | Enrol students; people, classes (batches) and records of **their department**; rosters and counts                                                     | Create, publish, archive or staff courses; content, assignments, quizzes, grades, attendance; assign roles; other departments |
| **Teacher** (`TEACHER`)                    | institution | Main Admin (or HOD creating the account) | Create courses they then teach (institution switch); content, assignments, quizzes, attendance, grading **in courses they teach**; read their rosters | Enrol or remove students; department administration                                                                           |
| **Student** (`STUDENT`)                    | institution | Main Admin / HOD / CSV import            | Learn in courses they are **actively enrolled** in; see their own attendance, submissions, grades, feedback                                           | See or change anyone else's records                                                                                           |

Course scope comes from rows, not from extra role assignments:

| Course role        | From                         | Notes                                                                     |
| ------------------ | ---------------------------- | ------------------------------------------------------------------------- |
| `COURSE_TEACHER`   | `course_staff` (TEACHER)     | Full control of the course's teaching and grading                         |
| `COURSE_ASSISTANT` | `course_staff` (ASSISTANT)   | Grade, review and attend. Cannot publish, configure or change grade rules |
| `COURSE_STUDENT`   | `course_enrolments` (ACTIVE) | Learner access to a course                                                |

**Several roles = several explicit assignments.** Nothing grants a role as a side effect: an HOD who also teaches holds
both `DEPARTMENT_ADMIN` and `TEACHER` (seed: `che.admin`); an HOD alone gets no teaching screens or APIs, and a Teacher
alone gets no admin console.

### Guard rails (enforced in code, tested)

- Nobody can change their own roles or permissions.
- Only the Main Admin assigns or removes roles (including making someone an HOD / Coordinator, and creating admin accounts).
- An HOD / Coordinator cannot act outside their department, and cannot create, publish, archive or staff courses.
- Teachers cannot enrol or remove students: `/teacher/classes/:id/enrolments` and `/candidates` answer 403. Enrolment is in the admin console.
- The last active `INSTITUTION_ADMIN` cannot be removed or suspended.
- A suspended account fails authentication; its existing sessions are revoked immediately.
- An enrolment that is `SUSPENDED` or `COMPLETED` keeps **read access to the student's own records** but blocks new submissions.
- Suspending or archiving an account requires a reason, revokes its sign-ins and is audited.
- A department admin's records outside their departments answer `404`, never `403`.
- Admin roles never grade, submit, release marks, take attendance, edit content, use the AI tutor or read private messages. Teaching APIs require the `TEACHER` role **and** a `course_staff` row.
- Nobody sees or sets another person's password. An admin can only remove it ("require a new password"); the person sets a new one by email.

### Institution switches (admin → Access and roles)

On top of the matrix, the institution can switch features off for everyone with a role (`settings.access`):
students' AI tutor, code execution, direct messages and question papers; teachers' course creation, creating exams and
similarity checks. (The old "teachers enrol students" switch is gone: enrolment is never a teacher's job. A stored
value for it is ignored.) A switched-off feature is refused by the API (403 with a plain reason) and hidden
by the app. See [admin.md](admin.md).

## 2. Permission catalogue and matrix

Legend: ✅ allowed · ◐ only within own scope / own records · — denied
Columns: **IA** Main Admin · **DA** HOD / Coordinator · **CT** course teacher · **CA** course assistant · **CS** course student

### Identity and institution

| Permission                                                 | IA  | DA     | CT               | CA               | CS     |
| ---------------------------------------------------------- | --- | ------ | ---------------- | ---------------- | ------ |
| `institution.manage` (settings, academic years, semesters) | ✅  | —      | —                | —                | —      |
| `department.manage`                                        | ✅  | ◐ own  | —                | —                | —      |
| `batch.manage`                                             | ✅  | ◐      | —                | —                | —      |
| `user.read`                                                | ✅  | ◐ dept | ◐ course members | ◐ course members | ◐ self |
| `user.create` / `user.import`                              | ✅  | ◐ dept | —                | —                | —      |
| `user.update` / `user.suspend`                             | ✅  | ◐ dept | —                | —                | —      |
| `role.assign`                                              | ✅  | —      | —                | —                | —      |
| `audit.read`                                               | ✅  | ◐ dept | ◐ own course     | —                | —      |
| `system.health.read`                                       | ✅  | —      | —                | —                | —      |

Every user can always read and update their own profile (name, avatar, password, notification preferences).

### Courses and content

| Permission                                 | IA  | DA  | CT                | CA  | CS                      |
| ------------------------------------------ | --- | --- | ----------------- | --- | ----------------------- |
| `course.create` / `course.archive`         | ✅  | —   | ◐ own (switch)    | —   | —                       |
| `course.read`                              | ✅  | ◐   | ✅                | ✅  | ◐ published only        |
| `course.update` (info, settings, sections) | —   | —   | ✅                | —   | —                       |
| `course.staff.manage` (assign teachers)    | ✅  | —   | ◐ assistants only | —   | —                       |
| `course.enrolment.manage`                  | ✅  | ◐   | —                 | —   | —                       |
| `course.members.read`                      | ✅  | ◐   | ✅                | ✅  | ◐ names only            |
| `resource.manage` (create, edit, publish)  | —   | —   | ✅                | —   | —                       |
| `resource.read`                            | —   | —   | ✅                | ✅  | ◐ published + available |

### Assignments

| Permission                                   | IA  | DA  | CT  | CA  | CS          |
| -------------------------------------------- | --- | --- | --- | --- | ----------- |
| `assignment.manage`                          | —   | —   | ✅  | —   | —           |
| `assignment.read`                            | —   | —   | ✅  | ✅  | ◐ published |
| `submission.create` (draft / submit)         | —   | —   | —   | —   | ◐ own       |
| `submission.read`                            | —   | —   | ✅  | ✅  | ◐ own       |
| `submission.grade` (score, rubric, feedback) | —   | —   | ✅  | ✅  | —           |
| `submission.return` (request correction)     | —   | —   | ✅  | ✅  | —           |
| `grade.release`                              | —   | —   | ✅  | —   | —           |
| `deadline.extend` (per-student extension)    | —   | —   | ✅  | —   | —           |

### Laboratory

| Permission                                     | IA  | DA  | CT  | CA  | CS          |
| ---------------------------------------------- | --- | --- | --- | --- | ----------- |
| `experiment.manage`                            | —   | —   | ✅  | —   | —           |
| `experiment.read`                              | —   | —   | ✅  | ✅  | ◐ published |
| `labwork.submit` (submit code for review)      | —   | —   | —   | —   | ◐ own       |
| `labwork.read`                                 | —   | —   | ✅  | ✅  | ◐ own       |
| `labwork.review` (comment, request correction) | —   | —   | ✅  | ✅  | —           |
| `labwork.verify`                               | —   | —   | ✅  | —   | —           |

### Quizzes

Built 14 Dec 2026 ([quizzes.md](quizzes.md)). `quiz.manage` is the course teacher only, `quiz.attempt.read` and `quiz.attempt.grade` are course staff, and students read their own attempt after release. Admin roles have no quiz access. The question bank is not built.

| Permission                                       | IA  | DA  | CT  | CA  | CS                         |
| ------------------------------------------------ | --- | --- | --- | --- | -------------------------- |
| `questionbank.manage`                            | —   | —   | ✅  | —   | —                          |
| `quiz.manage`                                    | —   | —   | ✅  | —   | —                          |
| `quiz.attempt`                                   | —   | —   | —   | —   | ◐ own, if eligible         |
| `quiz.attempt.read`                              | —   | —   | ✅  | ✅  | ◐ own, per review settings |
| `quiz.attempt.grade` (manual questions, regrade) | —   | —   | ✅  | ✅  | —                          |

### Gradebook

Main Admin keeps `gradebook.read` / `gradebook.export` for institution oversight; no admin screen uses them yet. HODs see rosters and counts only (no grades).

| Permission                                  | IA  | DA  | CT  | CA  | CS  |
| ------------------------------------------- | --- | --- | --- | --- | --- |
| `gradebook.configure` (categories, weights) | —   | —   | ✅  | —   | —   |
| `gradebook.read` (all students)             | ✅  | —   | ✅  | ✅  | —   |
| `gradebook.read.own` (released grades only) | —   | —   | —   | —   | ✅  |
| `grade.override` (with mandatory reason)    | —   | —   | ✅  | —   | —   |
| `gradebook.export`                          | ✅  | —   | ✅  | —   | —   |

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
