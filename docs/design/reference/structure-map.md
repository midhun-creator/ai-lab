# Website structure map

**Source:** the team's earlier prototype (`DOC-20260903-WA0006.zip`, folder `pro/`, 24 pages, React with mock data).
**Used for:** structure, sections, features, workflows and how they connect. **Nothing else.**
Its look, layout, colours, components and navigation design are **not** reused. Every screen is built in our design system (see [DESIGN.md](../../../DESIGN.md) and `apps/web/src/design/`).
**Written:** 9 December 2026.

In code, this map lives in one place: `SITE_MAP` in `apps/web/src/components/shell/nav.ts`. The rail, the phone bottom bar and the ⌘K palette all read it. A section appears for the right roles only after its route is built and it is switched to `live` (roadmap rule 6: nothing is faked). `live` can also list the roles a section already works for: Courses, Attendance, Calendar and Performance are live for students only until the teacher side is built.

---

## 1. Roles

| Role    | In the prototype                  | In AI LAB                                                                                 |
| ------- | --------------------------------- | ----------------------------------------------------------------------------------------- |
| Student | 12 pages                          | Student                                                                                   |
| Teacher | 6 teacher pages plus shared pages | Teacher (assistants later)                                                                |
| Admin   | 4 pages                           | Institution admin, and department admin with the same screens limited to their department |

One person can hold several roles. They see the combined navigation, not a role switcher.

## 2. Sections

Each section has a role, a roadmap phase and its route in our site.

| Section (route)                                      | Who              | Phase                  | What it contains                                                                                                                                                                                                                                                                                                                                           | Prototype pages it covers                                            |
| ---------------------------------------------------- | ---------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **Today** `/`                                        | all              | 1 (content in 3 and 5) | Role-aware dashboard. Student: courses with progress, deadlines, recent submissions, AI feedback, "resume learning". Teacher: pending verifications, today's schedule, quick actions, recent activity, at-risk students. Admin: users, courses, service health, quick actions.                                                                             | Dashboard, TeacherDashboard, AdminDashboard                          |
| **Courses** `/courses`                               | student, teacher | 2–3                    | List: course cards with modules, activities and progress. Course home: modules in order (locked, in progress, completed), each with resources, experiments and assignments. Teacher adds courses, modules, experiments, resources and assignments here.                                                                                                    | MyCourses, CoursePage, TeacherCourseManagement, "Labs & Experiments" |
| ↳ **Experiment** `/courses/$course/experiments/$exp` | student, teacher | 3–4                    | Objective, theory, algorithm, expected output; code stage status; record stage form (theory, algorithm, observed output); teacher verification status; "Open lab workspace".                                                                                                                                                                               | ExperimentPage                                                       |
| ↳ **Lab workspace** (full screen)                    | student          | 4                      | Files and editor, terminal with input/output, Run, Stop, Submit, test results (pass/fail per test), AI assistant panel with _Chat_ and _Feedback_ tabs (Explain code, Find error, Give hint, Explain error).                                                                                                                                               | ProgrammingWorkspace                                                 |
| **Assignments** `/assignments`                       | student          | 3                      | Tabs **To do** and **Submitted**. Table: assignment, course, due date, status, marks; filter. The submitted tab is the submissions history with feedback.                                                                                                                                                                                                  | Assignments, Submissions                                             |
| **Review** `/review`                                 | teacher          | 3–4                    | One queue with tabs **Lab records** and **Assignments**. Pending list → record, code and output side by side → award marks or request correction (feedback required) → next student.                                                                                                                                                                       | TeacherRecordReview                                                  |
| **AI tutor** (sidebar, ⌘J, no page)                  | student          | 4                      | The rose orb in the rail opens a sidebar from any page. It answers from the student's own data (deadlines, attendance, marks, timetable), explains an experiment, gives hints, and runs viva and quiz practice as cards in the chat. It knows the experiment on screen. Open questions need the AI server.                                                 | AITutorPage                                                          |
| **Attendance** `/attendance`                         | student, teacher | 2                      | Student: overall percentage, sessions attended and missed, course breakdown, warning below the threshold. Teacher: choose course, session and date; roll list with roll no., name, Present/Absent (and Late); save.                                                                                                                                        | Attendance, TeacherAttendance                                        |
| **Calendar** `/calendar`                             | student, teacher | 3                      | Month grid, upcoming list, legend. Event types: lab, assignment, exam, record, announcement, quiz, milestone.                                                                                                                                                                                                                                              | CalendarPage                                                         |
| **Integrity** `/integrity`                           | teacher          | 4                      | Pick an experiment and run the analysis; totals; similarity matrix; side-by-side code comparison; decision per pair (Clear or Flag, with a note).                                                                                                                                                                                                          | PlagiarismDashboard                                                  |
| **Exams** `/exams` and exam mode (full screen)       | student, teacher | 5                      | Exam list. Exam mode: rules screen, question navigator (current, answered, unanswered), timer, submit confirmation, submitted screen; violations (tab switch, focus loss, copy/paste, right-click) logged; auto-submit at the limit.                                                                                                                       | ExamMode                                                             |
| **Gradebook** `/gradebook`                           | teacher          | 5                      | Weighted categories, totals, release, CSV export. _Not in the prototype; from the roadmap._                                                                                                                                                                                                                                                                | —                                                                    |
| **Reports** `/reports`                               | all              | 5                      | Role-aware. Student "My performance": CGPA (if decided), attendance, assignments, verified records, course breakdown, download. Teacher "Class analytics": average attendance, lab completion, class average, grade distribution, recent assessments, CSV export. Admin "Institution analytics": activity, department performance, resource usage, export. | StudentReports, TeacherReports, AdminReports                         |
| **Institution** `/admin`                             | admins           | 2 and 5                | Tabs **People** (search, filter by role, status, add user, import CSV, suspend), **Structure** (departments, programs, years, semesters, batches), **Courses** (create, assign teachers, enrol), **System** (authentication options, AI server address and model, service health, sign everyone out, audit log).                                           | AdminUsers, AdminSettings, AdminDashboard (infrastructure)           |
| **Notifications** (header bell + `/notifications`)   | all              | 3                      | Popover from the bell, full page with **All** and **Unread**, mark all as read. 11 types: assignment, resource, verified, attendance, feedback, announcement, deadline, exam, AI feedback, plagiarism (teacher), marks.                                                                                                                                    | Notifications, Header bell                                           |
| **Search** (⌘K)                                      | all              | 1, full in 5           | Pages and actions now; courses, people, experiments, assignments, records as they arrive.                                                                                                                                                                                                                                                                  | GlobalSearch                                                         |
| **Settings** `/settings`                             | all              | 1                      | Appearance, Security and devices; profile.                                                                                                                                                                                                                                                                                                                 | Settings (stub in the prototype)                                     |
| **Sign in** `/login`                                 | —                | 1                      | Sign in. Self sign-up is an open decision (roadmap).                                                                                                                                                                                                                                                                                                       | Login                                                                |

## 3. Workflows

**Lab record (the core loop)**

1. Student opens an experiment from a course module.
2. Opens the lab workspace, writes code, runs it against visible tests, then submits. Code statuses: Not started → In progress → Submitted → Passed / Failed.
3. The record form unlocks only after the code stage passes. Student writes theory, algorithm and observed output; the code is attached automatically.
4. Record statuses: Not started → Writing → Ready to submit → Submitted → Under review → Correction required / Verified.
5. Teacher reviews in **Review**, then verifies with marks or requests a correction with feedback. The student fixes it and resubmits as a new version. Verified records are locked.
6. Notifications go out at each step; Today and Calendar show the deadline.

**Assignment:** published in a course module → student drafts and submits (statuses: Not submitted → Draft → Submitted → Under review → Graded) → teacher grades in **Review** → teacher releases marks → student is notified and sees feedback under _Submitted_.

**Attendance:** teacher marks a session → student percentages update → a warning notification is sent below the threshold → at-risk flag (Phase 5).

**AI help:** one AI tutor, the rose orb, everywhere: the sidebar on every page and the panel in the lab workspace (same conversation). AI feedback after submission is labelled informational; the teacher's grade is final.

**Integrity:** after the code deadline, the teacher runs the check for an experiment → reviews high-similarity pairs → Clear or Flag. Nothing is penalised automatically.

**Exam:** published by the teacher → student reads the rules and starts in full screen → answers with the navigator → violations are logged → submits, or is auto-submitted at the time or violation limit → the teacher sees the log.

## 4. How the sections connect

- **Courses is the hub.** Experiments, resources, assignments and exams all live in a course module. Assignments, Calendar and Today are views _across_ courses of the same records. Nothing is copied.
- **Experiment → Workspace → Record → Review** is one chain. The workspace and the record stage both belong to the experiment.
- **Review** gathers everything a teacher must act on. Today shows its count; notifications link into it.
- **Reports and Gradebook** read marks, attendance and record status; they never hold their own copies.
- **Notifications** link to the record they are about.

## 5. Where we differ from the prototype (structure only)

| Prototype                                                          | AI LAB                                                                                 | Why                                                     |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Separate dashboards per role at `/dashboard`, `/teacher`, `/admin` | One **Today** page that adapts to the roles                                            | One home; people with two roles don't switch dashboards |
| "Labs & Experiments" in the menu linked to My Courses              | Experiments live inside courses                                                        | Avoids two routes to the same thing                     |
| Assignments and Submissions as two pages                           | One page with _To do_ and _Submitted_ tabs                                             | Same records, two filters                               |
| Separate pages for record and assignment review                    | One **Review** queue with two tabs                                                     | Matches the prototype's own tabs                        |
| Admin users and settings as separate pages                         | **Institution** with tabs                                                              | Department admins get the same screens, scoped          |
| Role decided by a dropdown at sign-in                              | Roles come from the account                                                            | Security (done in Phase 1)                              |
| Mock data, Judge0 and Ollama assumed                               | Real API; execution and AI via the hardware gateways, with a "not available yet" state | Roadmap rule 6                                          |
