# Data model (PostgreSQL 17)

The schema is defined in `apps/api/prisma/schema.prisma` and changed only through migrations. This document gives the intent: entities, key columns and the **invariants** the database or the domain must enforce.

## Conventions

- Primary keys are `id uuid` (UUIDv7, which sorts by time and is generated in the app). Never identify records by name or filename.
- Every table has `created_at timestamptz` and `updated_at timestamptz`. Mutable aggregates also carry `version int` for optimistic locking.
- All timestamps are `timestamptz` in UTC. Display uses the institution's time zone (`institutions.timezone`, e.g. `Asia/Kolkata`).
- Status columns are Postgres enums matching [state-machines.md](state-machines.md).
- Academic records are soft-archived (`archived_at`) and never cascade-deleted. FKs use `ON DELETE RESTRICT` unless stated otherwise.
- Marks are `numeric(8,2)`. Never use floats for grades.
- `institution_id` sits on top-level tables, ready for multi-college tenancy later.

## ERD (core, Release 1 slice)

```mermaid
erDiagram
  institutions ||--o{ departments : has
  institutions ||--o{ academic_years : has
  academic_years ||--o{ semesters : has
  departments ||--o{ programs : offers
  programs ||--o{ batches : has
  users ||--o{ role_assignments : holds
  users ||--o{ user_sessions : has
  users ||--o| student_profiles : "is (student)"
  users ||--o| staff_profiles : "is (staff)"
  batches ||--o{ student_profiles : groups

  departments ||--o{ courses : owns
  semesters ||--o{ courses : runs_in
  courses ||--o{ course_teachers : staffed_by
  courses ||--o{ course_enrolments : has
  courses ||--o{ course_sections : contains
  course_sections ||--o{ activities : orders

  activities ||--o| resources : "is a"
  activities ||--o| assignments : "is a"
  activities ||--o| experiments : "is a"
  activities ||--o| quizzes : "is a"

  assignments ||--o{ submissions : receives
  submissions ||--o{ submission_versions : versions
  submission_versions ||--o{ submission_files : attaches
  submissions ||--o{ submission_reviews : reviewed_by

  experiments ||--o{ lab_submissions : receives
  lab_submissions ||--o{ lab_submission_versions : versions
  lab_submission_versions ||--o{ lab_reviews : reviewed

  question_categories ||--o{ questions : groups
  questions ||--o{ question_versions : versions
  quizzes ||--o{ quiz_slots : selects
  quizzes ||--o{ quiz_attempts : has
  quiz_attempts ||--o{ attempt_answers : records

  courses ||--o{ grade_categories : configures
  grade_categories ||--o{ grade_items : contains
  grade_items ||--o{ grades : records
  grades ||--o{ grade_history : changes

  file_assets }o--|| users : uploaded_by
```

## Entities

### Identity and institution

| Table              | Key columns                                                                                                               | Invariants                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `institutions`     | name, code, timezone, settings jsonb (sections in [admin.md](admin.md#settings-the-institution-controls))                 | each section validated on read, defaults on failure      |
| `departments`      | institution_id, name, code, description, email, phone, archived_at                                                        | unique (institution_id, code)                            |
| `programs`         | department_id, name, code, level, duration_semesters, total_credits, description                                          | unique code per institution                              |
| `academic_years`   | institution_id, label, starts_on, ends_on, status                                                                         | non-overlapping per institution                          |
| `semesters`        | academic_year_id, number, starts_on, ends_on, status                                                                      | within year dates                                        |
| `batches`          | program_id, label (e.g. "2024–27"), current_semester, section (A/B), admission_year, capacity, advisor_id (class teacher) | unique (program, label, section); students ≤ capacity    |
| `batch_transfers`  | student_id, from_batch_id, to_batch_id, reason, by_id, at                                                                 | append-only history of class changes                     |
| `system_errors`    | at, method, path, status, message, trace_id, user_id                                                                      | 5xx only, no request bodies; cleared by retention        |
| `users`            | institution_id, username, email, full_name, password_hash (argon2id), status, last_login_at                               | unique lower(username), lower(email) per institution     |
| `student_profiles` | user_id PK, registration_no, batch_id, enrolment_status                                                                   | unique registration_no per institution                   |
| `staff_profiles`   | user_id PK, employee_no, department_id, designation                                                                       | unique employee_no                                       |
| `role_assignments` | user_id, role, scope_type, scope_id, granted_by                                                                           | unique (user, role, scope)                               |
| `user_sessions`    | user_id, refresh_token_hash, family_id, user_agent, ip, expires_at, revoked_at                                            | reusing a rotated refresh token revokes the whole family |
| `auth_tokens`      | user_id, purpose (`INVITE`/`RESET`), token_hash, expires_at, used_at                                                      | single use                                               |

### Courses

| Table               | Key columns                                                                                                                               | Invariants                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `courses`           | department_id, semester_id, code, title, description, status, starts_on, ends_on, settings jsonb                                          | unique (semester_id, code)                           |
| `course_teachers`   | course_id, user_id, role (`TEACHER`/`ASSISTANT`)                                                                                          | user has `TEACHER` role                              |
| `course_enrolments` | course_id, user_id, status, enrolled_at                                                                                                   | unique (course_id, user_id); user has `STUDENT` role |
| `course_sections`   | course_id, title, summary, position, status                                                                                               | position unique per course                           |
| `activities`        | course_id, section_id, type (`RESOURCE`/`ASSIGNMENT`/`EXPERIMENT`/`QUIZ`), title, position, status, available_from, completion_rule jsonb | one subtype row per activity                         |

`activities` is the shared parent for ordering, visibility, completion and calendar dates. Each subtype table uses `activity_id` as its PK and FK.

### Resources and files

| Table                  | Key columns                                                                         | Notes                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `file_assets`          | storage_key, original_name, mime_type, size_bytes, sha256, uploaded_by, scan_status | Bytes live in object storage. Keys are random and never user-supplied |
| `resources`            | activity_id, kind (`FILE`/`FOLDER`/`PAGE`/`URL`/`VIDEO`), body (rich text), url     | —                                                                     |
| `resource_files`       | resource_id, file_asset_id, position                                                | —                                                                     |
| `activity_completions` | activity_id, user_id, state, completed_at                                           | unique (activity, user)                                               |

### Question papers

| Table             | Key columns                                                                                                                                                | Notes                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `question_papers` | course_id, title, kind (`INTERNAL`/`MODEL`/`END_SEMESTER`/`SUPPLEMENTARY`), held_on (date), duration_minutes, max_marks, body (markdown), file_url, status | Past exam papers for a course. Students see only `PUBLISHED` papers of courses they are enrolled in. Index (course_id, held_on) |

### Assignments

| Table                                           | Key columns                                                                                                                                                               | Invariants                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `assignments`                                   | activity_id, instructions, opens_at, due_at, cutoff_at, max_marks, submission_types[], max_files, max_file_mb, allowed_mime[], max_attempts, late_policy jsonb, rubric_id | opens_at ≤ due_at ≤ cutoff_at                                 |
| `assignment_extensions`                         | assignment_id, user_id, extended_until, granted_by, reason                                                                                                                | —                                                             |
| `submissions`                                   | assignment_id, student_id, status, current_version_no, last_submitted_at                                                                                                  | unique (assignment, student)                                  |
| `submission_versions`                           | submission_id, version_no, text_body, submitted_at, late, idempotency_key                                                                                                 | **immutable once submitted**; unique (submission, version_no) |
| `submission_files`                              | version_id, file_asset_id                                                                                                                                                 | —                                                             |
| `submission_reviews`                            | submission_id, version_id, reviewer_id, score, feedback, rubric_scores jsonb, action (`GRADE`/`RETURN`)                                                                   | append-only                                                   |
| `rubrics` / `rubric_criteria` / `rubric_levels` | course_id, title / criterion, max_points / level, points                                                                                                                  | —                                                             |

### Laboratory

| Table                     | Key columns                                                                                                                                         | Invariants                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `experiments`             | activity_id, number, aim, theory, requirements, procedure, expected_output, viva_questions jsonb, due_at, max_marks                                 | unique (course, number)      |
| `lab_submissions`         | experiment_id, student_id, status (`NOT_STARTED`/`SUBMITTED`/`IN_REVIEW`/`CORRECTION_REQUESTED`/`VERIFIED`), current_version_no, marks, verified_at | unique (experiment, student) |
| `lab_submission_versions` | lab_submission_id, version_no, code, submitted_at                                                                                                   | **immutable once submitted** |
| `lab_reviews`             | lab_submission_id, version_id, reviewer_id, decision (`COMMENT`/`CORRECTION`/`VERIFY`), comment, marks                                              | append-only                  |

### Quizzes (built 14 Dec 2026)

Graded, untimed course quizzes ([quizzes.md](quizzes.md)). The question bank, random slots and several attempts of the earlier plan are not built.

| Table            | Key columns                                                                                                                       | Invariants                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `quizzes`        | course_id, title, instructions, closes_at (optional), status (`DRAFT`/`PUBLISHED`), published_at, results_released_at, created_by | questions locked and unpublish refused once any attempt exists; only an unanswered draft is deleted |
| `quiz_questions` | quiz_id, position, type (`CHOICE`/`SHORT`), prompt, options jsonb, correct_option, marks                                           | unique (quiz, position); `correct_option` never leaves the server before release                   |
| `quiz_attempts`  | quiz_id, student_id, status (`IN_PROGRESS`/`SUBMITTED`), started_at, saved_at, submitted_at, score, graded_at                       | unique (quiz, student); submit is one conditional update, so it happens once                       |
| `quiz_answers`   | attempt_id, question_id, choice, text, auto_marks, awarded_marks, feedback, graded_by, graded_at                                  | primary key (attempt, question); awarded_marks overrides auto_marks                                |

### Exams (exam mode, built 12 Dec 2026)

Proctored online exams, one attempt per student. Separate from the quiz tables above.

| Table            | Key columns                                                                                                                                                                                                                          | Invariants                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `exams`          | course_id, title, instructions, opens_at, closes_at, duration_minutes, max_violations, violation_action (`AUTO_SUBMIT`/`WARN`), shuffle_questions, shuffle_options, marks_component, status (`DRAFT`/`PUBLISHED`/`RESULTS_RELEASED`) | closes_at after opens_at; paper locked once any attempt exists (time can still be extended)     |
| `exam_questions` | exam_id, position, type (`SINGLE`/`MULTIPLE`/`TRUE_FALSE`/`SHORT`/`NUMERIC`/`CODE`), prompt, options jsonb, answer jsonb, marks, language                                                                                            | the answer never leaves the server until results are released                                   |
| `exam_attempts`  | exam_id, student_id, status, started_at, deadline_at, submitted_at, submit_reason (`STUDENT`/`TIME`/`VIOLATIONS`), violation_count, session_key, last_seen_at, question_order, option_order, score                                   | unique (exam, student); deadline = min(start + duration, closes_at); one live tab (session key) |
| `exam_answers`   | attempt_id, question_id, response jsonb (original option indexes), saved_at, auto_marks, awarded_marks, feedback, graded_by                                                                                                          | primary key (attempt, question)                                                                 |
| `exam_events`    | attempt_id, type, counted, at (server), client_at, detail jsonb (seconds, paste length, key; never pasted text)                                                                                                                      | append-only: a trigger blocks UPDATE                                                            |

On release, each score is scaled into the chosen marks column (`assessment_marks`, rounded to 0.5).

### Messages (built 14 Dec 2026)

- **Conversation**: `kind` DIRECT | GROUP | CLASS, optional `title`, `description`, `courseId`, `directKey` (unique `lowId:highId` for private chats), `open` (course groups anyone in the course can join), `posting` EVERYONE | STAFF, `createdById`, `lastMessageAt`, `archivedAt`. One CLASS channel per published course (partial unique index `conversations_class_course_key`), created on first visit.
- **ConversationMember** (PK conversation + user): `role` OWNER | ADMIN | MEMBER, `joinedAt`, `leftAt` (soft leave), `lastReadAt`, and the member's own `pinned`, `muted`, `hidden`. Class channel seats are created lazily; access to a class channel is always checked against the course (staff, or an ACTIVE enrolment), never the seat alone.
- **Message**: `senderId` (null for system lines), `body`, `replyToId`, `system`, `createdAt`, `editedAt` (own messages, 15 minutes), `deletedAt` + `deletedById` (soft delete: the body is hidden, the row stays).
- **MessageAttachment** (message + StoredFile, `position`): StoredFile purpose `MESSAGE`; PDFs and PNG/JPEG/WebP/GIF up to 10 MB, checked by magic bytes.
- **MessageReaction** (message + user + emoji) from a fixed set.
- `Course.studentDirectMessages` (default true): whether students who share the course may message each other privately. Course staff switch it.

Unread = messages after `coalesce(lastReadAt, joinedAt)` that aren't yours, system or deleted; muted conversations are left out of the header count. Live updates go over `GET /v1/messages/stream` (server-sent events; in-memory per API instance for now).

### Integrity: code similarity (built 14 Dec 2026)

A teacher checks one experiment (lab code) or assignment (typed text) for students who handed in the same work. Runs are history: a new run never changes an old one; only verdicts change afterwards. Teacher-only: students never see a run, score or verdict.

| Table               | Key columns                                                                                                                                                                                                                   | Invariants                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `integrity_runs`    | course_id, activity_id, source (`LAB`/`ASSIGNMENT`), status (`RUNNING`/`DONE`/`FAILED`), progress 0–100, pairs_compared, error, started_by_id, started_at, finished_at                                                        | one RUNNING run per task (a second start returns it); RUNNING older than 10 min reads as FAILED |
| `integrity_entries` | run_id, student_id, version_id (a `lab_submission_versions` or `submission_versions` row, by source), tokens (own, after starter code), lines, skipped (`SHORT`/`EMPTY`)                                                      | unique (run, student); versions are immutable, so the code shown later is the code compared     |
| `integrity_pairs`   | run_id, a_id, b_id (entries), score 0–100, coverage_a, coverage_b, kind (`EXACT`/`RENAMED`/`PARTIAL`), matched_tokens, longest_run, verdict (`PENDING`/`DISMISSED`/`CONFIRMED`/`NEEDS_TALK`), note, verdict_by_id, verdict_at | only pairs scoring 40 or more are stored; unique (run, a, b); CONFIRMED needs a note            |
| `integrity_regions` | pair_id, a_start, a_end, b_start, b_end (1-based inclusive lines), tokens                                                                                                                                                     | one copied stretch, in order on side A                                                          |

**How a check works** (`apps/api/src/integrity/engine.ts`, after JPlag, MOSS and Dolos):

1. Each latest version is split into tokens; comments, docstrings and spacing are dropped. A normalised copy replaces identifiers with `V`, numbers and booleans with `N`, strings with `S`; keywords and library names stay. Assignment text is compared word by word (lower case), never renamed.
2. Starter code is tiled against each submission first and masked: it can never match. Fewer than 20 own tokens (30 words for text) → skipped `SHORT`; no text → `EMPTY`.
3. Winnowing (k = 5, window 4) picks fingerprints; pairs sharing under 10 % of the smaller set are not compared further.
4. Greedy String Tiling over the normalised tokens finds copied stretches of 10 tokens or more (text: 10 words).
5. Score = 2 × matched ÷ (own tokens A + own tokens B). `EXACT` when the token streams are identical as written; `RENAMED` when 95 % or more of both sides matched (names, values or block order changed); otherwise `PARTIAL`.
6. Bands: very high ≥ 85, high ≥ 65, medium ≥ 40. Groups: students joined by pairs of 65 or more (union-find), three or more per group; worked out when read, never stored.

Each run and each verdict is written to `audit_events` (`integrity.run.started`, `integrity.verdict.set`). Endpoints under `/v1/teacher/integrity`.

### Gradebook

| Table              | Key columns                                                                                                   | Invariants                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `grade_categories` | course_id, name, weight, drop_lowest, aggregation (`WEIGHTED_MEAN`/`SUM`)                                     | weights per course sum to 100 when weighted |
| `grade_items`      | course_id, category_id, source_type (`ASSIGNMENT`/`EXPERIMENT`/`QUIZ`/`MANUAL`), source_id, max_marks, hidden | one item per source activity                |
| `grades`           | grade_item_id, student_id, value numeric null, excused, status (`DRAFT`/`RELEASED`), feedback                 | unique (item, student)                      |
| `grade_history`    | grade_id, old_value, new_value, changed_by, reason, source                                                    | append-only                                 |

### Supporting

| Table                                                  | Purpose                                                                                                                                        |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `outbox_events`                                        | id, type, aggregate_type, aggregate_id, payload, created_at, processed_at: written in the same transaction as the change                       |
| `notifications`                                        | user_id, type, title, body, link (route + ids), status, read_at                                                                                |
| `notification_preferences`                             | user_id, type, in_app, email                                                                                                                   |
| `audit_events`                                         | actor_id, action, entity_type, entity_id, before jsonb, after jsonb, reason, ip, at. **The app's DB role is INSERT/SELECT only on this table** |
| `background_jobs`                                      | type, status, progress, payload, result, error, created_by                                                                                     |
| `integration_settings`                                 | kind (`AI`/`EXECUTION`), base_url, encrypted secret, enabled, last_health_at                                                                   |
| `ai_conversations` / `ai_messages` / `ai_usage_events` | Release 2 (tables created now, gateway returns 503 until configured)                                                                           |
| `execution_jobs` / `execution_results`                 | Release 2 (same)                                                                                                                               |

## Derived data (never stored as a second truth)

- **Today page and calendar:** queried from `activities` + subtype dates + the user's own submission/lab/attempt state.
- **Attendance %, course total and progress:** computed by the domain services. Cached rows (if added for speed) are rebuilt from events and are never edited directly.
