# Project status: work completed so far

**As of:** 8 December 2026
**Stage:** Foundation complete. No product features built yet. Nothing committed to git yet (waiting for team review).

This document records what exists today. The plan for the rest of the website is in [roadmap.md](roadmap.md) (5 phases). We are in **Phase 1**: the foundation is done; the design system and final app shell are next.

> **About the current UI.** The screens that exist (sign-in, the "Today" page, security settings, the sidebar layout) are **temporary placeholders**. They were built only to prove that sign-in, sessions and the API work end to end. They are **not** the project's design. The real UI design will be provided by the team and will replace them. The reusable parts underneath (routing, data fetching, sign-in handling, theme switching) stay.

---

## 1. How the development environment was created

| Step             | What was done                                                                                                                                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spec review      | Read the full _AI LAB — Complete Functional and Technical Project Specification_ and agreed the scope for the Dec 28 demo.                                                                                                         |
| Working model    | Claude writes the code. The team (6 people, 2 leads) gives requirements, reviews and tests. Website first, mobile app later. The hardware (AI server, code-execution machine) is a separate track that connects only through APIs. |
| Project folder   | `proj/` created as a git repository (`main` branch) with a monorepo layout.                                                                                                                                                        |
| Toolchain        | Node.js 22 (`.nvmrc`), pnpm 12.21.0 (pinned in `package.json`), Turborepo to run tasks across packages.                                                                                                                            |
| Docker           | OrbStack installed on the Mac (via Homebrew) to run Docker containers.                                                                                                                                                             |
| Engineering docs | `docs/` written before any code: technology decision, permissions, state machines, data model, API conventions, platform guide.                                                                                                    |

## 2. Docker setup

All supporting services run in Docker through one file: `infra/docker-compose.yml` (project name `ailab`). The app code (API and website) runs directly on the computer with Node for fast reloads.

| Service        | Image (pinned)          | Purpose                                                                | Port on your computer        |
| -------------- | ----------------------- | ---------------------------------------------------------------------- | ---------------------------- |
| `postgres`     | `postgres:17-alpine`    | Main database                                                          | 5432                         |
| `redis`        | `redis:7-alpine`        | Cache and background jobs (used from the next phases)                  | 6379                         |
| `storage`      | `rustfs/rustfs:1.0.7`   | Private file storage, S3-compatible (MinIO no longer publishes images) | 9000 (API), 9001 (console)   |
| `storage-init` | `amazon/aws-cli:2.43.4` | Runs once: creates the `ailab` bucket if missing                       | —                            |
| `mailpit`      | `axllent/mailpit:v1.34` | Catches outgoing email during development                              | 1025 (SMTP), 8025 (inbox UI) |

Also configured:

- **Health checks** on every long-running service. `pnpm infra:up` waits until they are healthy.
- **Named volumes** keep the data across restarts: `pgdata`, `redisdata`, `storagedata`.
- **All passwords and ports are settings** in `infra/.env` (template: `infra/.env.example`), with safe development defaults.
- Services find each other by **service name** (`storage:9000`), never by IP address.
- **Backup and restore:** `pnpm backup` saves the database (`pg_dump`) and all stored files into `backups/<date>/` with checksums. `pnpm restore` puts them back on any computer. Both were tested end to end.
- Test database `ailab_test` is created and wiped automatically for every test run, so tests never touch development data.

## 3. Technology stack

> **Note:** no Oracle products are used. The database is **PostgreSQL 17**. If "Oracle stack" referred to something specific (for example an Oracle Database requirement from the college), tell us and we will review it before the next phase.

| Layer                  | Technology                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language               | TypeScript 7 everywhere (website, API, shared contracts)                                                                                                     |
| Repository             | pnpm workspaces + Turborepo monorepo                                                                                                                         |
| Website                | React 19, Vite 8, TanStack Router (type-safe pages), TanStack Query (data caching)                                                                           |
| Styling and components | Tailwind CSS v4, shadcn-style components built on Radix UI, lucide icons, sonner (toasts), Inter font                                                        |
| Forms                  | react-hook-form + zod validation (same rules as the server)                                                                                                  |
| API                    | NestJS 12 on Fastify 5                                                                                                                                       |
| Database access        | Prisma 7 (schema, migrations, generated client) with the PostgreSQL driver adapter                                                                           |
| Database               | PostgreSQL 17                                                                                                                                                |
| Shared contracts       | `packages/contracts`: zod schemas, permission list, error codes. Used by the website now and by the mobile app later                                         |
| Security               | argon2id password hashing, JWT access tokens (15 min, `jose`), rotating refresh tokens in an httpOnly cookie, rate limiting, security headers (helmet), CORS |
| Logging                | pino (structured JSON logs, request IDs)                                                                                                                     |
| Testing                | Vitest against a real PostgreSQL database                                                                                                                    |
| Planned, not yet used  | Redis + BullMQ (jobs), Server-Sent Events (live notifications), Playwright (end-to-end tests), Monaco (code editor), Tiptap (rich text)                      |
| Mobile (later)         | Recommended: React Native + Expo, sharing the contracts package. Decided after the website is stable                                                         |

Full reasons for each choice: [adr/0001-stack.md](adr/0001-stack.md).

## 4. Installed software and dependencies

**On the computer**

- Node.js 22 (22.23.3 here), pnpm 12.21.0
- OrbStack (Docker engine with Compose v2)

**Root workspace:** turbo, typescript, prettier.

**API (`apps/api`)**

- Runtime: `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-fastify`, `fastify`, `@fastify/cookie`, `@fastify/cors`, `@fastify/helmet`, `@fastify/rate-limit`, `@prisma/client`, `@prisma/adapter-pg`, `pg`, `argon2`, `jose`, `zod`, `dotenv`, `nestjs-pino`, `pino`, `pino-http`, `reflect-metadata`, `rxjs`
- Development: `prisma`, `vitest`, `unplugin-swc`, `@swc/core`, `supertest`, `tsx`, `concurrently`, `pino-pretty`, type packages

**Website (`apps/web`)**

- Runtime: `react`, `react-dom`, `@tanstack/react-router`, `@tanstack/react-query`, `radix-ui`, `react-hook-form`, `@hookform/resolvers`, `zod`, `lucide-react`, `sonner`, `class-variance-authority`, `clsx`, `tailwind-merge`, `@fontsource-variable/inter`
- Development: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `@tanstack/router-plugin`, `tw-animate-css`, type packages

**Contracts (`packages/contracts`):** `zod`.

Exact versions are locked in `pnpm-lock.yaml`.

**Clean-up noted for the next phase:** `@testcontainers/postgresql` is installed but not used (tests use the Compose database), and three development packages are listed with `*` instead of a version range. Both are minor; the lockfile already pins them.

## 5. Development configuration

| Area                 | Configuration                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Environment files    | `pnpm setup:env` creates `infra/.env` and `apps/api/.env` from the `.example` templates and generates a random `JWT_SECRET`. Real `.env` files are never committed. |
| API settings         | Validated at start-up (`apps/api/src/config/env.ts`). The API refuses to start if a setting is missing or wrong.                                                    |
| Database             | Prisma schema `apps/api/prisma/schema.prisma`. 2 migrations. Seed script `pnpm db:seed` creates demo data.                                                          |
| Database protections | Case-insensitive unique usernames and emails. The audit log cannot be edited or deleted (database trigger). Role-scope consistency check.                           |
| Website → API        | The Vite dev server forwards `/v1` requests to the API (`API_PROXY_TARGET`, default `http://localhost:3000`).                                                       |
| Code style           | Prettier, `.editorconfig`, strict TypeScript (`tsconfig.base.json`).                                                                                                |
| Git                  | `.gitignore` (dependencies, builds, `.env`, backups), `.gitattributes` (LF line endings everywhere).                                                                |
| Task runner          | `turbo.json`: build, dev, typecheck, lint, test with correct ordering (contracts build first).                                                                      |
| Desktop app previews | `.claude/launch.json` starts the API (port 3000) and website (port 5173).                                                                                           |

**Daily commands**

| Command                                     | Does                                      |
| ------------------------------------------- | ----------------------------------------- |
| `pnpm infra:up` / `pnpm infra:down`         | Start / stop Docker services (data kept)  |
| `pnpm dev`                                  | Run API and website with live reload      |
| `pnpm db:deploy` / `pnpm db:migrate`        | Apply migrations / create a new migration |
| `pnpm db:seed`                              | Load demo data                            |
| `pnpm test`, `pnpm typecheck`, `pnpm build` | Checks                                    |
| `pnpm backup` / `pnpm restore`              | Save / restore database and files         |

## 6. Cross-platform setup

**Computers:** macOS, Windows (Docker Desktop + WSL2) and Linux, on both Intel/AMD (amd64) and ARM (arm64). Details and known limitations: [platform.md](platform.md).

- Every Docker image was checked in its registry for amd64 and arm64 builds.
- Native packages (argon2, Prisma, SWC, esbuild) have ready-made builds for Windows x64, Linux x64/arm64 and macOS, confirmed in the lockfile.
- All project scripts are plain Node.js: no bash, PowerShell, `cp`, `openssl` or hard-coded paths.
- The lockfile is committed and installs use `--frozen-lockfile`, so every computer gets identical packages.
- Not yet tried on a physical Windows or Linux machine.

**Website and future mobile app**

- The API is the only place where rules are enforced. Both apps will be clients of the same API (`/v1`).
- Request and response shapes, permissions and error codes live in `packages/contracts`, which the mobile app will reuse.
- Sign-in already supports both: the website keeps the refresh token in a secure cookie, and the API design allows the mobile app to keep it in secure device storage instead.
- Errors use one standard format (RFC 9457) that any client can read.
- The API is versioned (`/v1`) so the mobile app can stay compatible as the website changes.

## 7. Current development status

**Done and tested (foundation)**

| Area                               | State                                                                                                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engineering docs                   | Done: rules, scope, permissions, state machines, data model, API conventions, platform guide                                                                                                                                                  |
| Monorepo and tooling               | Done                                                                                                                                                                                                                                          |
| Docker environment, backup/restore | Done, tested                                                                                                                                                                                                                                  |
| Database core                      | Done: institution, departments, programs, academic years, semesters, batches, users, student/staff profiles, role assignments, sessions, audit log, outbox, idempotency keys                                                                  |
| Sign-in and sessions               | Done: login, token refresh with rotation and theft detection, logout, list and revoke sessions, change password, lockout after repeated failures                                                                                              |
| Permissions engine                 | Done: roles (institution admin, department admin, teacher, student) and course-level roles, checked per resource                                                                                                                              |
| Audit log                          | Done: append-only                                                                                                                                                                                                                             |
| API endpoints                      | `POST /v1/auth/login`, `POST /v1/auth/refresh`, `POST /v1/auth/logout`, `GET /v1/auth/sessions`, `DELETE /v1/auth/sessions/:id`, `POST /v1/auth/password/change`, `GET /v1/me`, `GET /v1/health/live`, `GET /v1/health/ready`, `GET /v1/time` |
| Demo data                          | 1 institution, 2 departments, 1 program, 1 academic year (2 semesters), 17 users (admins, 2 teachers, 12 students, 1 suspended)                                                                                                               |
| Tests                              | 45 automated tests, all passing                                                                                                                                                                                                               |
| Website                            | Working plumbing (routing, sign-in, auto token refresh, cross-tab logout, light/dark theme) with **placeholder screens only**                                                                                                                 |

**Not started yet** (phase numbers from [roadmap.md](roadmap.md))

- The real UI design (to be provided by the team) — Phase 1
- Institution and course management, CSV user import, enrolment, attendance — Phase 2
- Resources, experiments, assignments, notifications, calendar, dashboards — Phase 3
- Programming workspace, lab code review, AI assistant and tutor, plagiarism check — Phase 4
- Exams, gradebook, at-risk students, reports — Phase 5 (admin console built 14 Dec 2026)
- Mobile app
- End-to-end browser tests, CI pipeline

**Phase 1 app shell (8 Dec 2026):** the web app now uses the main theme from [DESIGN.md](../DESIGN.md): design tokens, icon rail and mobile bottom bar, page header with a ⌘K search palette, messages and notifications popovers (empty until those modules exist), account menu, an intro animation, page build-in motion, tilted cards, and accent / tilt / reduce-motion settings. Today, Settings (Appearance, Security), sign-in and signed-out screens are restyled. Still to do: switch the font to Plus Jakarta Sans (its install is blocked until `jose@6.3.1` passes the 1-day supply-chain age rule) and design the dark theme.

**Centralized design system (9 Dec 2026):** all visual values now live in two files, `apps/web/src/design/theme.css` (tokens, type scale, motion) and `apps/web/src/design/system.ts` (component recipes and status colours). New shared components (StatCard, IconTile, EmptyState, DetailList, SettingRow, StatusBadge) replaced the copies inside pages. A guard script (`pnpm --filter @ailab/web lint:design`) fails on raw colours or sizes outside `src/design/`. Navigation for every role comes from one site map (`components/shell/nav.ts`), built from the earlier prototype's structure: [structure-map.md](design/reference/structure-map.md). Sections appear only when built.

**Student section (9 Dec 2026):** the sign-in page was redesigned and the whole student side is built against real data. The API gained courses, modules, resources, assignments, experiments with test cases, lab code submissions with reviews, class sessions, attendance and notifications (migration `20261209115241_academics`, demo content in `apps/api/prisma/seed-academics.ts`, endpoints under `/student/*` and `/notifications`). Pages: Today, Courses, course home, reading, experiment (Code → Code review → Verified), a full-screen lab workspace (`/workspace/:id`), Lab, Assignments (write, autosave, submit, feedback), Attendance, Calendar, Notifications (with the header bell), AI tutor (viva practice and quiz) and My performance. Code execution and the AI assistant need `EXECUTION_GATEWAY_URL` and `AI_GATEWAY_URL`. Until those are set, the pages say so plainly and never fake results. Hidden tests never reach the student. Code can be submitted only after it passes the visible tests, and grades show only once the teacher releases them. On phones the bottom bar shows four sections and a More menu. The AI tutor has no page of its own: an Electric Ice orb opens it as a sidebar from anywhere (⌘J), answering from the student's own data. The palette was brightened the same day (lighter base, white cards, livelier forest green, a lit hero card, richer chart colours); values are in `apps/web/src/design/theme.css` and DESIGN.md. The rail expands into a labelled sidebar (chevron or ⌘\\, remembered) and becomes a slide-in drawer on phones. The Library section was removed on request (resources stay inside each course). Every course now has four sections as tabs under the course banner: Overview (modules, up next, announcements, about), Experiments (the Lab board narrowed to the course), Notes (the course's readings, links and videos by module) and Question papers (past papers by year, with a reader page and the original PDF). Each tab has its own URL and they are defined once in `apps/web/src/components/learning/course-sections.tsx`, so adding a section is one route file plus one entry. Question papers are a new table (migration `20261209173612_question_papers`, demo papers in `apps/api/prisma/seed-papers.ts`, endpoints `GET /student/courses/:id/papers` and `GET /student/papers/:id`). Teachers can't add papers from the app yet; that comes with the teacher section. The digital lab record was removed on request: lab work is now **Code → Code review → Verified**. The student submits code that passes its visible tests; the teacher reviews that version and verifies it or asks for a correction (migration `20261209200000_lab_code_review` keeps existing submissions and reviews, drops the written record fields and renames the tables to `lab_submissions`). Code is read-only while in review and once verified. Next: the teacher and admin sections.

**Forgot password (9 Dec 2026):** the sign-in page lost its green illustration panel; the form now sits centred, with **Forgot password?** under it. Recovery is a real e-mail flow at `/forgot-password`: e-mail → 6-digit code (Mailpit catches it in development: http://localhost:8025) → new password → signed out everywhere and a notice e-mailed. Security rules are listed in [api-conventions.md](api-conventions.md#authentication); 20 API tests cover it.

**Exam mode (12 Dec 2026):** proctored online exams, end to end. Teachers get an **Exams** tab per class: a builder (single and multiple choice, true/false, numeric with tolerance, short answer, typed code), security settings (violation limit, auto-submit or warn, shuffling), a marks column, checks before publishing, and notifications to students. The paper locks once anyone starts; time can still be given. A live monitor shows who is writing, submitted or flagged. Each attempt has a review page with answers against the key, marks and feedback for short and code answers, the event timeline, and **Give more time / Reopen** with a reason kept in the audit log. Releasing results writes scores into the marks column and notifies students. Students see exams in the course **Exams** tab, on Today while one is open, in the calendar and in notifications. The exam runs on its own full-screen page (`/exam/:id`): rules and an "I understand" box, then the paper with a server-owned timer, a navigator, flag for review, autosave (kept and retried when offline) and a review before submitting. Counted violations: pressing Back, leaving or reloading, switching tabs or apps, focus away for 2 s or more, leaving full screen, pasting, and opening the exam in a second tab or device. Logged only: copy, cut, drop, right-click, blocked shortcuts, connection gaps, a second screen, and a browser that can't go full screen. At the limit the server submits. Time runs out on the server even if the page is closed. A website can deter and record cheating; it cannot fully prevent it. Migrations `20261212131458_exams` and `*_exam_events_append_only`; endpoints under `/teacher/exams`, `/teacher/exam-attempts`, `/student/exams` and `/student/exam-attempts`; 16 API tests in `apps/api/test/exams.test.ts`. Code answers are marked by the teacher (no execution yet).

**Messages (14 Dec 2026):** the header's message button now opens a full messaging system, the same for students and teachers. Every published course has a **class channel** with its teachers and active students (names, PRNs, a Teacher badge). **Private chats**: teacher ↔ student when they share a course; teacher ↔ teacher across the institution; student ↔ student when they share a course whose teachers allow it (on by default, switched in the channel's details). Losing permission keeps the history readable but read-only. **Groups**: teachers create them (optionally tied to a course, open for the class to join, or teachers-only posting), add and remove people and admins, rename, archive; students join open groups from **New conversation → Join a group**; when the owner leaves, the group passes to an admin, then a teacher, then the longest member. Messages support replies, reactions, edit (15 minutes), remove (own, or any by course staff and group admins, audited), PDFs and pictures up to 10 MB, read receipts, typing, online presence, pin, mute, search and filters. Live over server-sent events with a polling fallback; optimistic sending with retry. Page `/messages` (`/messages/:id`); endpoints under `/v1/messages`; migrations `20261212154318_messages` and `*_messages_class_channel_unique`; 11 API tests in `apps/api/test/messages.test.ts`. Live updates are in-memory per API instance (Redis pub/sub when the API is scaled out).

**Admin console (14 Dec 2026):** the admin section is built: one **Admin console** entry in the rail for institution admins and coordinators (department admins), with its own layout (console index, compact header, ledger figures, dense solid tables) in the same design system. Sections: Overview; Departments (create, edit, codes, activate, coordinators, statistics, teachers, students, courses); Academic structure (academic years and semesters with dates, close and archive; programs with level, length and credits; classes with sections, seats, class teacher, move to the next semester, graduate); Courses and teaching (create, staff, hand over, enrol a class or students, publish, archive, teacher workload); People (students, teachers and admins: create, CSV import checked first and all-or-none, export, edit, numbers, department, class transfers with history, suspend/archive/reactivate with a reason, sign out, require a new password, roles, academic history, sign-ins, activity); Access and roles (what students and teachers may use, password and sign-in policy, permission matrix); Audit log (filters, before/after, export); System for institution admins (health of database, storage, mail, Redis and gateways, server errors, storage use, backup verification, retention clean-up, recovery of archived records, gateway addresses and tests, email sender and test, maintenance mode, sign everyone out); Institution (details, academic policies, defaults, calendar at a glance). Institution settings are enforced by the API: switched-off features are refused, password rules apply to new passwords, maintenance refuses students and teachers, and new assignments and experiments start from the institution's policies. Pure admins land in the console; admins have no messages. Migration `20261214133847_admin`; endpoints under `/v1/admin`; 31 API tests in `apps/api/test/admin.test.ts`. Full description: [admin.md](admin.md).

**Integrity: code similarity (14 Dec 2026):** teachers check an experiment or an assignment for students who handed in the same work. New **Integrity** section in the rail (`/integrity`): every experiment and assignment on the teacher's courses with its latest check. A task page (`/integrity/lab/:id`, `/integrity/assignment/:id`) runs the check in the background with live progress, then shows totals (compared, flagged by band, groups, awaiting a verdict), the pairs list (highest first, band filter, hide dismissed), **Groups** (three or more students, with a score grid) and **Students** (own tokens, skipped, highest match). A pair page (`/integrity/pairs/:id`) puts both submissions side by side with each copied stretch in its own colour, jumps both panes to a stretch, dims starter lines, and records the teacher's verdict (Dismissed, Needs a talk, Confirmed with a note). Earlier runs stay available. It finds exact copies (comments and spacing changed), renamed or reordered copies, and partial copies; starter code and very short work are ignored. Course teachers and assistants only; runs and verdicts are audited. Linked from each class's **Lab** table and from **Assignments**. Migration `20261214090414_integrity`; demo data in `apps/api/prisma/seed-integrity.ts` (CHE602 "Queue using two stacks" and "Infix to postfix by hand"); 16 API tests in `apps/api/test/integrity.test.ts`. Method: [data-model.md](data-model.md#integrity-code-similarity-built-14-dec-2026).

**Quizzes, attendance export, My submissions (14 Dec 2026):** three features, end to end. **Course quizzes** ([quizzes.md](quizzes.md)): teachers write multiple-choice and short-answer quizzes per class (Quizzes tab), publish, unpublish while nobody has started, mark short answers with feedback and release results; students answer from a Quizzes page or the course's Quizzes tab, with answers saved as they type and one guarded submit. Choice answers are marked on submit; the key never reaches students before release. New tables `quizzes`, `quiz_questions`, `quiz_attempts`, `quiz_answers` (migration `20261214144558_quizzes`). **Attendance export** ([attendance-export.md](attendance-export.md)): Export to Excel on the register for one session or a date range, saved registers only, with a summary first and a formatted two-sheet workbook written without a new dependency. **My submissions** ([student-submissions.md](student-submissions.md)): `/submissions` lists the student's assignments and lab code across courses with one stage scale (draft, submitted, under review, returned, completed), marks and feedback once visible, filters, search and sort. Tests: `quizzes.test.ts`, `attendance-export.test.ts`, `student-submissions.test.ts`.

**Roles and responsibilities (15 Dec 2026):** four roles with one name each: **Main Admin**, **HOD / Coordinator**, **Teacher**, **Student** ([permissions.md](permissions.md)). Teachers no longer enrol or remove students (the API answers 403; the class Students tab is a read-only roster; the "teachers enrol students" switch is gone). HODs enrol students and manage people, classes and records in their own department, but no longer create, publish, archive or staff courses, and no longer assign roles. Only the Main Admin assigns roles (including HOD / Coordinator) and runs course administration. The permission table no longer gives either admin role any teaching permission. No schema or data change; existing courses, staff and enrolments are untouched. Tests in `admin.test.ts`, `class-management.test.ts`, `auth.test.ts`, `policy.service.spec.ts`.

**Open items**

- Team review of this foundation, then the first git commit.
- Windows and Linux teammates to try the quick start on their computers.
- Team to review and agree the 5-phase roadmap ([roadmap.md](roadmap.md)). It now covers every feature of the earlier prototype, which is the reference for features only (its UI and structure are not reused).
- Team to answer the open decisions listed in the roadmap (account creation first).
- **Design direction chosen (8 Dec 2026):** the team's screen recording of the "Haven" dashboard (CodexUI dashboard-v62) is the primary design reference. Full analysis: [design/reference/video-analysis.md](design/reference/video-analysis.md). This replaces directions A/B/C and the rejected "Lines & Margins" proposal. Team confirmed: no licence issue with CodexUI; this is the main theme with AI LAB's own touches; dark theme designed by us later. [DESIGN.md](../DESIGN.md) rewritten from the analysis (old proposal archived in [design/archive/](design/archive/)). More references from the team will follow.
