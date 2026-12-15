# AI LAB — Engineering Documentation

AI LAB is an AI-powered learning management system and digital programming laboratory for colleges. It is a next-generation alternative to Moodle. This folder is the **implementation source of truth**. When code and these docs disagree, fix whichever one is wrong in the same change.

The full product spec (what we want) lives outside the repo:
`AI LAB — Complete Functional and Technical Project Specification.md`.
These docs say **exactly how** we build it.

| Doc | Purpose |
|---|---|
| [adr/0001-stack.md](adr/0001-stack.md) | Technology choices and the reasons for them |
| [permissions.md](permissions.md) | Roles, permissions, scopes, and who can do what |
| [admin.md](admin.md) | The admin console: sections, institution settings, what admins never do |
| [quizzes.md](quizzes.md) | Course quizzes: authoring, answering, marking, release |
| [attendance-export.md](attendance-export.md) | Attendance export to Excel from the register |
| [student-submissions.md](student-submissions.md) | The student's My submissions page |
| [state-machines.md](state-machines.md) | Allowed states and transitions for every workflow |
| [data-model.md](data-model.md) | Entities, relationships, invariants (PostgreSQL) |
| [api-conventions.md](api-conventions.md) | REST shape, auth, errors, pagination, idempotency |
| [platform.md](platform.md) | Supported OS/CPU, setup, start/stop, migrations, backup and restore |
| [status.md](status.md) | What has been completed so far and the current development stage |
| [roadmap.md](roadmap.md) | The 5 development phases for the website: scope, dates, exit criteria, feature coverage, open decisions |

## Scope

The full plan, phase by phase, is in [roadmap.md](roadmap.md). It covers every feature from the team's earlier prototype.

| Dec 28 demo (Phases 1–4) | January (Phase 5) | Depends on the hardware track | After Release 1 |
|---|---|---|---|
| Auth, roles, course-scoped permissions | Question bank, quizzes, proctored exam mode | Code execution (`ExecutionProvider`) | Mobile app |
| Institution, departments, academic periods, batches | Gradebook (weighted categories, release) | AI assistant, AI feedback, AI tutor (`AiProvider`) | Discussions, messaging |
| Users (manual + CSV import), courses, modules, enrolment | At-risk students | | Competencies, badges |
| Attendance | Student, teacher and admin reports | | Deeper analytics |
| Resources + private file storage, announcements | Admin settings, system health, audit viewer | | |
| Experiments with test cases | Full hardening and launch preparation | | |
| Assignments, versioned submissions, grading | | | |
| Programming workspace, digital lab records (code → record → verification) | | | |
| Plagiarism check | | | |
| Live notifications, calendar, dashboards | | | |

Features that depend on the hardware track have a real endpoint, contract and
UI. The backend returns `503 SERVICE_UNAVAILABLE` with a clear message until
the hardware service is configured. **Nothing is ever faked** (no canned AI
answers, no fake program output).

## Non-negotiable engineering rules

1. **The backend decides everything.** Deadlines, quiz time, permissions, grade release and state transitions are enforced on the server. The client only displays them.
2. **Each fact has one source of truth.** A submission's status lives in the submission. The calendar, the Today page and notifications read it; they never copy it.
3. **Accepted academic records are immutable.** Corrections create a new version. Grade changes write history.
4. **Every state change goes through a named domain operation** (`submitAssignment`, `verifyLabRecord`), never a generic "update status" endpoint.
5. **Every protected operation checks a permission** in the scope of its resource (course, department, institution).
6. **Multi-record changes run in one database transaction.** Events are written to an outbox inside that transaction.
7. **The contract comes first.** zod schemas in `packages/contracts` define every request and response; OpenAPI and clients are generated from them.
8. **Tests come with the code.** Domain rules get unit tests, endpoints get integration tests against real Postgres, and workflows get E2E tests.
9. **Every schema change is a migration.** Never edit the database by hand.
10. **Cross-platform by default.** Everything must work on macOS, Windows and Linux, on amd64 and arm64, from a fresh clone. Follow the checklist in [platform.md](platform.md#checklist-for-every-future-change).
