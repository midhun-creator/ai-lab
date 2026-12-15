# Admin console

The admin console is where the college is run. It lives at `/admin` in the same app as the
student and teacher sections, uses the same colours and components, and has its own layout:
a console index beside the work, a compact header, figure strips and dense tables.

Two roles get in:

| Role                | Called            | Sees                                                                                                                                                                                           |
| ------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INSTITUTION_ADMIN` | Main Admin        | Everything, including **System**. The only role that assigns roles and creates, publishes, archives and staffs courses                                                                         |
| `DEPARTMENT_ADMIN`  | HOD / Coordinator | The same screens, limited to the departments they coordinate. Enrols students; no course creation, status or staff; no role assignment; no System; read-only calendar and institution settings |

An HOD / Coordinator who also teaches holds two explicit roles (`DEPARTMENT_ADMIN` + `TEACHER`). They keep
teaching and also see an **Admin console** entry in the rail. Neither role implies the other (see
[permissions.md](permissions.md)). Pure admins (no student or teacher role) land in the
console when they sign in.

Every rule is enforced by the API (`apps/api/src/admin/`). The app only hides what the API
would refuse. A record outside a coordinator's departments answers **404**, not 403.

## Sections

| Section              | Route                              | What it does                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview             | `/admin`                           | Figures, things that need attention (each a link), departments, system state, recent activity                                                                                                                                                                                                                                                                                                                         |
| Departments          | `/admin/departments`, `/:id`       | Create (IA), edit, deactivate/reactivate (IA), codes (IA), contact details, HOD / Coordinators (add and remove: Main Admin), statistics, teachers, students, courses, programs                                                                                                                                                                                                                                        |
| Academic structure   | `/admin/structure?tab=`            | **Calendar**: academic years and semesters with dates and status; close and archive a period. **Programs**: diplomas and degrees with level, semesters, credits. **Classes**: admission batches and sections, current semester, seats, class teacher; move to the next semester, graduate, archive                                                                                                                    |
| Courses and teaching | `/admin/teaching`, `/:id`          | Courses by term, department and status; courses without a teacher; create a course (draft), publish and archive, add and remove teachers and assistants, hand teaching over (Main Admin); enrol a class or chosen students and change an enrolment (HOD in their department, Main Admin). **Teacher workload**: courses, students, sessions, registers taken, work to review, activity                                |
| People               | `/admin/people`, `/:id`, `/import` | Students, teachers and admins with filters and search; create; edit; registration numbers and employee IDs; department; class (transfer with a reason, history kept); suspend, archive, reactivate (reason required); sign out everywhere; require a new password; roles; academic history; teaching; sign-ins; activity. CSV import (checked first, all rows or none) and export                                     |
| Access and roles     | `/admin/access`                    | What students and teachers may use, password rules and sign-in length, administrators, the built-in permission matrix, what admins never do                                                                                                                                                                                                                                                                           |
| Audit log            | `/admin/audit`                     | Every audited action with filters (kind, dates, person, text), before/after, CSV export                                                                                                                                                                                                                                                                                                                               |
| System (IA)          | `/admin/system?tab=`               | **Health**: database, storage, mail, Redis, AI and execution gateways, runtime, database size, server errors. **Data and backups**: storage use, backups and verification, retention and clean-up, recovery of archived records. **Services**: gateway addresses with a connection test, sender name and reply-to with a test email. **Maintenance and security**: maintenance mode with a message, sign everyone out |
| Institution          | `/admin/institution`               | Name, time zone and contact details; academic policies; defaults for new work; the academic calendar at a glance                                                                                                                                                                                                                                                                                                      |

## Settings the institution controls

Stored as JSON on the institution, one section at a time (`PUT /v1/admin/institution/settings/:section`).
Every section is validated on read and falls back to its default, so older data never breaks the app.
`SettingsService` (`apps/api/src/settings/`) is the one reader.

| Section        | Applied where                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `academic`     | Attendance threshold: student Today and attendance, teacher rosters and at-risk flags. Late rule and attempts: given to new assignments (teachers can change attempts)         |
| `defaults`     | New courses (colour, theory/practical); new lab experiments (language). The teacher forms start from these                                                                     |
| `access`       | Student: AI tutor, running code, direct messages, question papers. Teacher: create courses, create exams, similarity checks. Off means the API refuses it and the app hides it |
| `security`     | Password length, digits, mixed case (new and changed passwords); how long a sign-in lasts                                                                                      |
| `maintenance`  | Students and teachers are refused (503) and see the message; admins keep working                                                                                               |
| `retention`    | Clean-up of ended sign-ins, read notifications and server errors. Coursework, grades and the audit log are never deleted                                                       |
| `email`        | Sender name and reply-to on sign-in codes and password resets                                                                                                                  |
| `integrations` | AI and execution gateway addresses (override the server's environment). IA only                                                                                                |

`GET /v1/me` returns `access`, `maintenance` and `policy` so the app can hide switched-off
features and start new work from the institution's defaults.

## What admins never do

Built in, not a setting:

- Grade work, release marks or change a teacher's grading.
- Submit work, take exams or use the AI tutor for anyone.
- Read private conversations. Admins have no messages.
- See or set anyone's password. "Require a new password" removes it; the person sets a new one with a code sent to their email.
- Delete audit events. The log is append-only; retention never touches it.
- Change their own roles or status, or suspend, archive or demote the last active Main Admin.
- HOD / Coordinators: act outside their departments, assign any role, or create, publish, archive or staff courses.
- Main Admins: teach, grade, take attendance or edit course content (that needs a Teacher role and a course).

Suspending or archiving an account revokes its sign-ins at once. Graduating a class archives
its students' accounts and completes their enrolments; records stay readable.

## API

All under `/v1/admin` (`admin.controller.ts`), allowed during maintenance:

- `overview`, `institution` (GET), `institution/profile`, `institution/settings/:section`, `access`, `audit`, `audit/export`
- `departments` (CRUD), `departments/:id/active`, `departments/:id/coordinators`
- `structure`, `years`, `semesters` (with `/:id/archive`), `programs` (`/:id/active`), `batches` (`/:id/active`, `/:id/promote`)
- `users` (list, create, export, import), `users/:id` (detail, edit), `/status`, `/sign-out`, `/password-reset`, `/roles`, `/transfer`
- `courses` (list, create, detail), `/status`, `/staff`, `/reassign`, `/enrolments`, `workload`
- `system/health`, `storage`, `backups`, `backups/:name/verify`, `errors`, `retention`, `retention/run`, `integrations/test`, `email/test`, `sign-out-everyone`, `recovery`

Backups are made and restored on the server (`pnpm backup`, `pnpm restore`; see
[platform.md](platform.md)). The console lists them from `BACKUP_DIR` (default `backups/`) and
verifies each file against its manifest. It never restores from the browser.

Server errors (5xx other than 503) are written to `system_errors` by the error filter, without
request bodies, and shown under System → Health.

## Files

- API: `apps/api/src/admin/` (people, structure, courses, oversight, system services), `apps/api/src/settings/`
- Contracts: `packages/contracts/src/admin.ts`
- Web: `apps/web/src/routes/_app/admin/`, `apps/web/src/components/admin/` (console layout, forms, dialogs, audit wording), `apps/web/src/lib/admin.ts`, recipes `adminConsole` in `apps/web/src/design/system.ts`
- Tests: `apps/api/test/admin.test.ts`
- Migration: `20261214133847_admin` (department contact, program credits, batch admission year/seats/class teacher, `batch_transfers`, `system_errors`, user phone)
