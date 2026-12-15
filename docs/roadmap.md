# Website development roadmap (5 phases)

**Updated:** 8 December 2026. The scope now covers every feature in the team's earlier prototype (see "Feature coverage" below).
**First demo:** 28 December 2026 (end of Phase 4).
**Current position:** the foundation part of Phase 1 is done (see [status.md](status.md)).

## How we work through the phases

1. **One phase at a time.** A phase starts only after the team signs off on the previous one.
2. **Each phase delivers a working slice:** database, API, website screens and tests together. Nothing is left "half-built for later".
3. **Each phase ends with a review.** The team tests it against the exit criteria, then we commit and tag it (`phase-1`, `phase-2`, …).
4. **Changes outside the current phase** go into the backlog at the bottom of this file instead of being built straight away.
5. **The UI follows the team's new design.** The earlier prototype is the reference for _features and rules only_. Its screens, layout and navigation are not reused. Until a screen's design arrives, we build its API and logic first and its screen last.
6. **Nothing is faked.** Features that depend on the hardware track (AI, code execution) show a clear "not available yet" state until the hardware service is connected.
7. Every phase follows the rules in [README.md](README.md) and the cross-platform checklist in [platform.md](platform.md). The other docs (permissions, state machines, data model) are updated in the phase that adds each feature.

## Overview

| Phase    | Name                                          | Main outcome                                                                               | Planned dates             |
| -------- | --------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------- |
| 1        | Foundation and design system                  | Real design applied; app shell, search and sign-in in the final design                     | done + 9–11 Dec           |
| 2        | Academic structure, people and attendance     | Admins set up the college; courses with modules, teachers and students; attendance         | 11–15 Dec                 |
| 3        | Course content, assignments and notifications | Resources, experiments, assignments with grading; live notifications, calendar, dashboards | 15–20 Dec                 |
| 4        | Programming lab and AI                        | Coding workspace, test cases, lab code review, AI assistant and tutor, plagiarism check    | 20–27 Dec                 |
| **Demo** |                                               | **Phases 1–4 shown working end to end**                                                    | **28 Dec**                |
| 5        | Exams, grades, reports and launch readiness   | Proctored exams, gradebook, at-risk students, reports, admin settings, full hardening      | Jan 2027 (dates to agree) |

The Dec 28 demo shows the complete student and teacher journey up to the lab: setting up the college, teaching, submitting, coding, reviewing and verifying lab code. Exams, gradebook and reports follow in Phase 5. If a phase overruns, we move items to the next phase. Testing is never skipped.

---

## Phase 1: Foundation and design system

**Goal:** a solid base that every later screen is built on, in the team's real design.

**Already done**

- Monorepo, Docker environment, backup and restore, cross-platform setup
- Database core, sign-in, sessions, permissions engine, audit log
- 45 automated tests

**Still to do**

- **Design system from the team's design:** colours, typography, spacing, icons, light/dark mode, motion. Base components: buttons, inputs, selects, tables, dialogs, tabs, toasts, empty and loading states, status badges.
- **App shell in the final design:** role-aware navigation, user menu, notification bell (wired in Phase 3), mobile layout.
- **Global search (⌘K):** navigation and quick actions now; it searches courses, people and work as each phase adds them.
- **Redesign existing screens:** sign-in, security settings (sessions, change password), 404 and error pages.
- **Account creation decision:** college-created accounts only, or also self sign-up with a college email (see open decisions).
- **Engineering setup:**
  - continuous integration (typecheck, tests, build on every push)
  - end-to-end browser tests (Playwright) with a sign-in test
  - OpenAPI documentation generated from the contracts
  - the small clean-ups listed in status.md

**Exit criteria**

- The team confirms the design system and shell match their design.
- Sign-in, sign-out, session revoke and password change work at desktop and phone widths.
- CI runs green; the first end-to-end test passes.

**Needs from the team:** the UI design (at least colours, fonts, shell layout and sign-in screen) by **10 Dec**.

---

## Phase 2: Academic structure, people and attendance

**Goal:** an administrator can set up the whole college, every user sees the right courses, and teachers can take attendance.

**Scope**

- **Institution setup:** departments, programs, academic years, semesters, batches. Create, edit and archive, with rules (for example, only one current academic year).
- **Users:** create and edit users, suspend and reactivate, reset password, assign roles with scope (for example, department admin of CHE).
- **CSV import of users:** upload, preview with row-by-row errors, then confirm. Runs as a background job (Redis + BullMQ), so large files work.
- **Courses:** create courses for a semester with code, name and description; sections; assign teachers and assistants.
- **Modules:** ordered modules inside each course. Modules can be scheduled or locked until a date or until the previous module is completed.
- **Enrolment:** enrol students one by one, by batch or by CSV; remove them and move them between sections.
- **Attendance:**
  - Teacher marks attendance per session (lecture or lab, date). Everyone starts as present; the teacher marks absent or late, with search and roll numbers.
  - Corrections are kept as history.
  - Students see attendance per course and overall, with a warning below the threshold (default 75%, set by the institution).
- **Screens:**
  - admin area (institution, departments, people, courses)
  - "My courses" for teachers and students
  - course home (overview, modules, people)
  - attendance marking and attendance views

**Exit criteria**

- An admin builds a department, a semester, a course with modules, and its enrolment from an empty system, including a 60-student CSV import.
- Department admins only see and change their own department; students only see courses they are enrolled in.
- A teacher marks attendance; the student's percentage and warning update correctly.

---

## Phase 3: Course content, assignments and notifications

**Goal:** the everyday teaching loop (teach, submit, grade, feedback), with everyone kept informed.

**Scope**

- **File storage:** private uploads with type and size limits, short-lived download links, upload progress.
- **Resources:** notes, presentations, PDFs, archives and links inside modules. Draft or published, visibility dates, ordering.
- **Announcements:** per course, by teachers.
- **Question papers:** teachers add past papers to a course (exam kind, date, duration, marks, the questions, an optional PDF), as draft or published. Students already read them in the course's Question papers section.
- **Experiments:** teachers create lab experiments in a module, with:
  - objective, theory, algorithm, instructions, expected output
  - programming language, marks, due date
  - test cases, visible and hidden

  Students see the experiment page. The coding and code review parts arrive in Phase 4.

- **Assignments:**
  - Setup: instructions, due date, late policy, allowed file types, maximum marks.
  - Submissions: text or files; drafts save automatically; final submit; every version is kept; deadlines are checked on the server.
  - Grading and release: marks and feedback in a review view that moves to the next student; grades stay hidden until the teacher releases them.
- **Submissions history** for students: everything they submitted, with status, marks and feedback.
- **Notifications:**
  - Live in-app notifications for: new assignment, new resource, deadline reminder, feedback, marks published, announcement, attendance warning. Types from later phases are added as they arrive.
  - Read/unread, "mark all as read", notification settings.
- **Calendar:** monthly view and upcoming list of labs, assignment deadlines, experiment deadlines, exams, quizzes and milestones. Everything is read from the source records, never copied.
- **Dashboards (first version):**
  - Student "Today": deadlines, recent submissions, course progress, attendance.
  - Teacher: items waiting for review, today's schedule, recent activity, quick actions.

**Exit criteria**

- A teacher publishes a resource and an assignment; a student submits; the teacher grades and releases; the student sees the grade and feedback and gets notified at each step.
- A late submission follows the late policy, enforced by the server.
- The calendar and dashboards show the same deadlines as the assignments themselves.

---

## Phase 4: Programming lab and AI

**Goal:** the features that make AI LAB more than an LMS: write and run code, have it reviewed and verified, and learn with an AI tutor.

**Scope**

- **Programming workspace** (full screen):
  - code editor (Monaco) with several files per experiment
  - terminal with program input and output; Run, Stop and Submit
  - code saves automatically to the server, not only to the browser
- **Code execution** through the execution gateway (hardware track):
  - runs the code against the experiment's test cases; hidden test cases are never shown to students
  - shows passed/failed per test, time and errors
  - until the execution service is connected, Run shows "not available yet"
- **Lab code review**, three steps (there is no written lab record):
  1. **Code:** the student writes the program, runs it until the visible tests pass, and submits it from the workspace.
  2. **Code review:** the teacher reviews the submitted code, and either moves on to verify it or requests a correction with a comment. The student fixes the code and resubmits it as a new version.
  3. **Verified:** the teacher confirms the code is correct and awards marks. Verified code is locked. A timeline shows every version and review.

  Statuses: Not started → Submitted → In code review → Correction required / Verified.

- **Teacher review view:** one queue for lab code and assignments, with search. Shows the code, test results and output side by side, and moves to the next student with the keyboard.
- **AI assistant in the workspace** (AI gateway, hardware track):
  - Explain code, Find error, Give hint, Explain this error. It receives the experiment, the code and the last error.
  - After code submission it writes **AI feedback**, shown separately and always labelled "informational; the teacher's grade is final".
- **AI tutor page:** choose an experiment as context, then:
  - **Chat** with quick actions
  - **Viva practice:** questions with answers revealed one by one
  - **Practice quiz:** short multiple-choice quiz with a score; not graded
  - **History** of past sessions

  The tutor gives hints and explanations, never full solutions.

- **Plagiarism check:**
  - Runs on our own server, so it doesn't depend on the hardware.
  - Compares all code submissions for an experiment and shows a similarity matrix and a side-by-side comparison.
  - The teacher marks each pair "Clear" or "Flag" with a note.
  - Scores are indicators only; nothing is penalised automatically.
- **Notifications added:** code verified, correction requested, AI feedback ready, plagiarism flag (teacher only).

**Exit criteria**

- The full lab flow works: run code, submit code, review, request correction, resubmit, verify.
- Code can't be submitted until its visible tests pass, and is read-only while in review; hidden test cases never reach the student's browser.
- With the hardware connected, Run and the AI give real results. Without it, they show the "not available" state and everything else still works.
- Plagiarism analysis finds a deliberately copied pair in test data.

**Needs from the hardware team:** the agreed API for code execution (languages, limits, test-case runs) and for the AI server. We can provide a draft by **15 Dec**.

---

## Phase 5: Exams, grades, reports and launch readiness

**Goal:** formal assessment, the complete picture of each student's progress, and a reliable, secure system ready for real use.

**Scope**

- **Question bank:** multiple choice, true/false, short answer, numerical, code questions; tagged by course and module.
- **Quizzes and exams:**
  - settings: open and close times, duration, attempts, shuffling, marks
  - timing is enforced by the server; answers save continuously and survive a dropped connection
  - automatic grading for objective questions; code questions run against test cases; teachers review short answers and code
- **Exam mode** (proctored) — first version built 12 Dec 2026 (see [status.md](status.md)); code questions are teacher-marked until execution is connected:
  - full-screen start screen with rules
  - question navigator
  - tab switches, focus loss, copy/paste and right-click are sent to the server as violations
  - automatic submission at a violation limit the teacher chooses (default 3)
  - the teacher sees a violation log for each attempt

  We will state clearly that a website can deter and record cheating but cannot prevent it completely.

- **Gradebook:**
  - weighted categories (assignments, lab experiments, quizzes, exams, attendance if wanted), totals
  - release to students, CSV export, grade-change history
- **At-risk students:**
  - flags for low attendance (below the threshold), overdue work, and a low average (default below 50%)
  - risk levels Medium / High / Critical, shown on the teacher dashboard
- **Reports:**
  - Student "My performance": attendance, assignments, lab completion and grade per course.
  - Teacher class reports: attendance, lab completion, grade distribution, recent assessments; CSV export.
  - Admin analytics per department.
  - PDF/Excel export where required.
- **Admin settings and system health:**
  - authentication options; AI server address and model name; "sign everyone out"
  - live health of the database, storage, execution and AI services
  - audit log viewer
- **Global search (full):** courses, people, experiments, assignments.
- **Hardening:**
  - end-to-end tests for every workflow
  - security review of permissions on every endpoint, file access and rate limits
  - performance with realistic data (hundreds of students)
  - accessibility (keyboard, screen readers, contrast)
  - phone-width checks on every screen except the workspace and exam mode, which are desktop-first
- **Launch preparation:** realistic demo data, user guides for each role, backup of the demo state, a run-through on a second computer.

**Exit criteria**

- A student takes a timed exam; it closes on time even if the browser is closed; the score and violation log are correct.
- The gradebook totals match the underlying marks; at-risk flags match the rules.
- All automated tests pass; every workflow has an end-to-end test; no known high-severity bugs.

---

## Feature coverage: earlier prototype → phase

Every feature found in the team's earlier prototype, and where it is built.

| Prototype feature                                                           | Phase                          |
| --------------------------------------------------------------------------- | ------------------------------ |
| Sign-in, role-based access                                                  | 1 (done)                       |
| Global search (⌘K)                                                          | 1 basic, 5 full                |
| Admin user management, CSV import                                           | 2                              |
| Courses, modules (with locking), enrolment                                  | 2                              |
| Attendance: teacher marking, student view, warnings                         | 2                              |
| Resources                                                                   | 3                              |
| Course management (create course, module, experiment, resource, assignment) | 2 and 3                        |
| Experiments with objective, theory, algorithm, expected output, test cases  | 3                              |
| Assignments, submissions history, grading                                   | 3                              |
| Notifications (11 types)                                                    | 3, with later types in 4 and 5 |
| Calendar (7 event types)                                                    | 3                              |
| Student and teacher dashboards                                              | 3, at-risk added in 5          |
| Programming workspace, code execution, test cases                           | 4                              |
| Lab code review (code → code review → verified)                             | 4                              |
| Teacher code review                                                         | 4                              |
| AI assistant in workspace, AI code feedback                                 | 4                              |
| AI tutor: chat, viva, practice quiz, history                                | 4                              |
| Plagiarism detection and teacher decision                                   | 4                              |
| Exam mode with violations and auto-submit                                   | 5                              |
| At-risk student detection                                                   | 5                              |
| Student, teacher and admin reports                                          | 5                              |
| Admin system settings and system health                                     | 5                              |

## Open decisions (needed before the phase that uses them)

| Decision                               | Needed by                 | Options                                                                                                                              |
| -------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Account creation                       | Phase 1                   | College-created accounts only (current design), or also self sign-up with a college email and admin approval                         |
| Attendance threshold and late rules    | Phase 2                   | Default 75%; does "late" count as present?                                                                                           |
| Programming languages in the workspace | Phase 3                   | Python only for the demo, or also C, C++, Java                                                                                       |
| Hardware APIs                          | Phase 4 (draft by 15 Dec) | What the hardware team builds for execution (the prototype assumed Judge0) and AI (the prototype assumed a local Ollama/Gemma model) |
| Quizzes vs exams                       | Phase 5                   | One assessment system with a "proctored exam" setting (recommended), or two separate features. **Built as two features on 14 Dec 2026** ([quizzes.md](quizzes.md)); team to confirm |
| CGPA                                   | Phase 5                   | Calculated by AI LAB, imported from the college system, or not shown                                                                 |
| Final delivery date                    | Before Phase 5            | Phase 5 dates in January                                                                                                             |

## After Release 1 (not in these 5 phases)

- **Mobile app** (React Native + Expo recommended), using the same API and contracts.
- Discussions and messaging, competencies and badges, deeper analytics.
- Production deployment on the college's server.

## Backlog (requests that came up during a phase)

| Date | Request | Raised by | Planned for |
| ---- | ------- | --------- | ----------- |
| —    | —       | —         | —           |
